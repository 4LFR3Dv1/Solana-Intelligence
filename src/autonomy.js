import { shallowRef } from 'vue';
import { fetchAutonomy } from './data/market.js';
import { dispatch, state } from './state.js';
import { messages, sending, findingFrom } from './conversation.js';

export const autonomy = shallowRef({
  enabled: null,
  phase: 'idle',
  mission: null,
  telegram: null,
  memory: [],
});

const applied = new Map();
let timer = null;
let inFlight = false;

const userBusy = () =>
  sending.value ||
  (state.value.phase === 'investigating' && !String(state.value.investigation?.id ?? '').startsWith('auto_'));

function appendAuto(message) {
  if (messages.value.some(item => item.id === message.id)) return;
  messages.value = [...messages.value, message];
}

function applyMission(mission) {
  if (mission.phase === 'error') {
    appendAuto({
      id: `auto-${mission.id}`,
      role: 'agent',
      auto: true,
      error: `Autonomous investigation failed: ${mission.error ?? 'unknown'}`,
    });
  } else if (mission.phase === 'recognizing' || mission.phase === 'investigating') {
    try {
      dispatch({ type: 'start_investigation', symbol: mission.symbol, requestId: mission.id });
    } catch { /* the mission is retried on the next poll */ }
  } else {
    // finding / dialogue: materialize the same finding a chat would produce.
    if (state.value.finding?.id !== mission.id) {
      try {
        if (!(state.value.phase === 'investigating' && state.value.investigation?.id === mission.id)) {
          dispatch({ type: 'start_investigation', symbol: mission.symbol, requestId: mission.id });
        }
        dispatch({ type: 'resolve_investigation', requestId: mission.id, finding: findingFrom(mission, mission.symbol) });
        for (const command of mission.document?.commands ?? []) {
          try { dispatch(command); } catch { /* commands are best-effort */ }
        }
      } catch { /* keep the autonomous message visible even if the finding is stale */ }
    }
    appendAuto({
      id: `auto-${mission.id}`,
      role: 'agent',
      auto: true,
      runId: mission.runId,
      document: mission.document,
      trace: mission.observation?.trace ?? [],
      news: mission.observation?.news ?? [],
      model: mission.model ?? null,
      usage: mission.usage ?? null,
      durationMs: mission.durationMs ?? null,
      delivery: mission.telegram,
    });
    if (mission.phase === 'dialogue') {
      try { dispatch({ type: 'return_to_island' }); } catch { /* already returned */ }
    }
  }

  applied.set(mission.id, mission.phase);
  if (applied.size > 40) applied.delete(applied.keys().next().value);
}

async function tick() {
  if (inFlight) return;
  inFlight = true;
  try {
    const data = await fetchAutonomy().catch(() => null);
    if (!data || !timer) return;
    autonomy.value = data;
    if (data.enabled === false) {
      stopAutonomy();
      return;
    }
    const mission = data.mission;
    if (!mission) return;
    if (!['recognizing', 'investigating', 'finding', 'dialogue', 'error'].includes(mission.phase)) return;
    if (applied.get(mission.id) === mission.phase) return;
    if (Date.now() - Date.parse(mission.startedAt) > 5 * 60_000) {
      applied.set(mission.id, mission.phase);
      return;
    }
    if (userBusy()) return;
    applyMission(mission);
  } finally {
    inFlight = false;
  }
}

export function startAutonomy(intervalMs = 2500) {
  if (timer) return;
  void tick();
  timer = setInterval(() => { void tick(); }, intervalMs);
}

export function stopAutonomy() {
  autonomy.value={enabled:false,phase:'idle',mission:null,telegram:null,memory:[]};
  clearInterval(timer);
  timer = null;
}
