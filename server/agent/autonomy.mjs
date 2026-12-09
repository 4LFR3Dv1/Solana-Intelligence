import { digest } from './context.mjs';
import { events, configured } from '../coingecko.mjs';
import { investigate } from './investigate.mjs';
import { canInvestigate, remember, recentMemory } from './memory.mjs';
import { publishPublication, telegramStatus } from '../telegram.mjs';

const ENABLED = () => process.env.SI_AUTONOMY !== '0';
const START_DELAY_MS = Number(process.env.SI_AUTONOMY_DELAY_MS ?? 20_000);
const COOLDOWN_MS = Number(process.env.SI_AUTONOMY_COOLDOWN_MS ?? 10 * 60_000);
const EVENT_COOLDOWN_MS = Number(process.env.SI_AUTONOMY_EVENT_COOLDOWN_MS ?? 60 * 60_000);
const MIN_QUALITY = Number(process.env.SI_AUTONOMY_MIN_QUALITY ?? 0.25);
const MAX_PER_HOUR = Number(process.env.SI_AUTONOMY_MAX_PER_HOUR ?? 4);
const USER_QUIET_MS = Number(process.env.SI_AUTONOMY_USER_QUIET_MS ?? 120_000);
const RECOGNITION_MS = Number(process.env.SI_AUTONOMY_RECOGNITION_MS ?? 2_500);
const FINDING_HOLD_MS = Number(process.env.SI_AUTONOMY_FINDING_HOLD_MS ?? 2_500);
const MISSION_TTL_MS = 5 * 60_000;

let mission = null;
let last = null;
let lastStartedAt = 0;
let starts = [];
let scanning = false;
let timer = null;
let ttlTimer = null;
let userActiveAt = 0;
let lastScan = null;

export function noteUserActivity() {
  userActiveAt = Date.now();
}

/**
 * Highest-quality real event, with a floor so a tiny threshold crossing does
 * not trigger an expensive investigation. Sorting is stable by recency.
 */
export function pickCandidate(list, { minQuality = MIN_QUALITY } = {}) {
  return [...(list ?? [])]
    .filter(event => Number.isFinite(event?.quality) && event.quality >= minQuality)
    .sort((a, b) => b.quality - a.quality || String(b.lastSeen).localeCompare(String(a.lastSeen)))[0] ?? null;
}

function publicMission(value) {
  if (!value) return null;
  return {
    id: value.id,
    phase: value.phase,
    symbol: value.symbol,
    startedAt: value.startedAt,
    completedAt: value.completedAt ?? null,
    event: value.event,
    runId: value.runId ?? null,
    document: value.document ?? null,
    observation: value.observation ?? null,
    usage: value.usage ?? null,
    model: value.model ?? null,
    durationMs: value.durationMs ?? null,
    route: value.route ?? null,
    principal: value.principal ?? null,
    telegram: value.telegram ?? null,
    error: value.error ?? null,
  };
}

function startMission(event) {
  clearTimeout(ttlTimer);
  if (mission) last = mission;
  const startedAt = new Date().toISOString();
  mission = {
    id: `auto_${digest({ event: event.id, startedAt }).slice(0, 12)}`,
    phase: 'recognizing',
    symbol: event.symbol,
    startedAt,
    event,
  };
  lastStartedAt = Date.now();
  starts.push(lastStartedAt);
  setTimeout(() => { void runMission(mission.id); }, RECOGNITION_MS);
}

async function runMission(id) {
  if (!mission || mission.id !== id) return;
  mission = { ...mission, phase: 'investigating' };
  try {
    const result = await investigate(mission.symbol, {
      trigger: mission.event,
      autonomous: true,
      reasoningEffort: 'medium',
      maxOutputTokens: 6000,
      timeoutMs: 120_000,
    });
    mission = {
      ...mission,
      phase: 'finding',
      completedAt: new Date().toISOString(),
      runId: result.runId,
      document: result.document,
      observation: result.observation,
      usage: result.usage,
      route: result.route,
      principal: result.principal,
    };
    const telegram = await publishPublication(mission, mission.event).catch(error => ({
      configured: Boolean(process.env.SI_TELEGRAM_BOT_TOKEN),
      sent: 0,
      failed: 0,
      total: 0,
      reason: 'publish_error',
      detail: String(error?.message ?? error).slice(0, 160),
    }));
    mission = { ...mission, telegram };
    last = mission;
    await remember({
      key: mission.event.id,
      symbol: mission.symbol,
      type: mission.event.type,
      quality: mission.event.quality,
      firstSeen: mission.event.firstSeen,
      lastSeen: mission.event.lastSeen,
      runId: mission.runId,
      status: 'completed',
      hypothesis: mission.document?.hypothesis ?? null,
      investigatedAt: mission.completedAt,
    }).catch(() => {});
    setTimeout(() => {
      if (mission?.id === id) {
        mission = { ...mission, phase: 'dialogue' };
        last = mission;
      }
    }, FINDING_HOLD_MS);
    ttlTimer = setTimeout(() => {
      if (mission?.id === id) mission = null;
    }, MISSION_TTL_MS);
  } catch (error) {
    mission = {
      ...mission,
      phase: 'error',
      completedAt: new Date().toISOString(),
      error: error instanceof Error ? `${error.code ?? 'error'}: ${error.message}`.slice(0, 360) : String(error).slice(0, 360),
    };
    last = mission;
    await remember({
      key: mission.event.id,
      symbol: mission.symbol,
      type: mission.event.type,
      quality: mission.event.quality,
      firstSeen: mission.event.firstSeen,
      lastSeen: mission.event.lastSeen,
      runId: null,
      status: 'failed',
      hypothesis: null,
      investigatedAt: new Date().toISOString(),
    }).catch(() => {});
    ttlTimer = setTimeout(() => {
      if (mission?.id === id) mission = null;
    }, 60_000);
  }
}

export async function scanAutonomy({ force = false } = {}) {
  if (!ENABLED()) {
    lastScan = { at: new Date().toISOString(), reason: 'disabled' };
    return { started: false, reason: 'disabled' };
  }
  if (scanning || (mission && !['dialogue', 'error', 'idle'].includes(mission.phase))) {
    return { started: false, reason: 'busy' };
  }
  if (!configured().key) {
    lastScan = { at: new Date().toISOString(), reason: 'coingecko_unconfigured' };
    return { started: false, reason: 'coingecko_unconfigured' };
  }
  if (!process.env.SI_AGENT_BRIDGE_TOKEN) {
    lastScan = { at: new Date().toISOString(), reason: 'bridge_unconfigured' };
    return { started: false, reason: 'bridge_unconfigured' };
  }

  const now = Date.now();
  starts = starts.filter(at => now - at < 3600_000);
  const recent = await recentMemory(24).catch(() => []);
  const completedAt = recent
    .map(entry => Date.parse(entry.investigatedAt))
    .filter(at => Number.isFinite(at));
  const lastCompletedAt = completedAt.length ? Math.max(...completedAt) : 0;
  const completedLastHour = completedAt.filter(at => now - at < 3600_000).length;
  if (!force) {
    if (now - Math.max(lastStartedAt, lastCompletedAt) < COOLDOWN_MS) return { started: false, reason: 'cooldown' };
    if (Math.max(starts.length, completedLastHour) >= MAX_PER_HOUR) return { started: false, reason: 'hourly_limit' };
    if (now - userActiveAt < USER_QUIET_MS) return { started: false, reason: 'user_active' };
  }

  scanning = true;
  try {
    const payload = await events();
    const sorted = [...(payload.events ?? [])].sort((a, b) => b.quality - a.quality);
    let candidate = null;
    for (const event of sorted) {
      if (event.quality < MIN_QUALITY) break;
      if (await canInvestigate(event.id, { cooldownMs: EVENT_COOLDOWN_MS })) {
        candidate = event;
        break;
      }
    }
    if (!candidate) {
      lastScan = { at: new Date().toISOString(), reason: 'no_candidates' };
      return { started: false, reason: 'no_candidates' };
    }
    startMission(candidate);
    lastScan = { at: new Date().toISOString(), reason: 'started', event: candidate.id };
    return { started: true, event: candidate };
  } catch (error) {
    lastScan = { at: new Date().toISOString(), reason: 'scan_failed', detail: String(error?.message ?? error).slice(0, 160) };
    return { started: false, reason: 'scan_failed' };
  } finally {
    scanning = false;
  }
}

export function startAutonomy() {
  if (!ENABLED() || timer) return;
  timer = setInterval(() => { void scanAutonomy(); }, 30_000);
  setTimeout(() => { void scanAutonomy(); }, START_DELAY_MS);
}

export async function getAutonomyState() {
  const allMemory = await recentMemory(24).catch(() => []);
  const memory = allMemory.slice(0, 6);
  const completedAt = allMemory
    .map(entry => Date.parse(entry.investigatedAt))
    .filter(at => Number.isFinite(at));
  const lastCompletedAt = completedAt.length ? Math.max(...completedAt) : 0;
  const lastAt = Math.max(lastStartedAt, lastCompletedAt);
  return {
    enabled: ENABLED(),
    phase: mission?.phase ?? 'idle',
    mission: publicMission(mission),
    lastMission: last && last.id !== mission?.id ? publicMission(last) : null,
    cooldownUntil: lastAt ? new Date(lastAt + COOLDOWN_MS).toISOString() : null,
    startsLastHour: Math.max(
      starts.filter(at => Date.now() - at < 3600_000).length,
      completedAt.filter(at => Date.now() - at < 3600_000).length,
    ),
    maxPerHour: MAX_PER_HOUR,
    minQuality: MIN_QUALITY,
    lastScan,
    telegram: telegramStatus(),
    memory,
  };
}
