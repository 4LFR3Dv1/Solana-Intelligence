import { buildObservation, canonicalJson, digest, resolveMetric } from './context.mjs';
import { compileInvestigation, SCHEMA } from './compile.mjs';
import { deriveIdempotencyKey, completeAgent, loadAgentConfig } from '../agent.mjs';
import { appendRun } from './journal.mjs';
import { runExclusive } from './queue.mjs';

const DEFAULT_MAX_OUTPUT_TOKENS = 6000;

const ALLOWED_REFS = [
  'obs:market.price',
  'obs:market.change24h',
  'obs:market.rvol',
  'obs:market.score',
  'obs:market.signal',
  'obs:market.volumeLast24h',
  'obs:market.volumeAvg7d',
  'obs:market.liquidityUsd',
  'obs:market.marketCap',
  'obs:series',
];

export function buildPrompt(observation, trigger = null) {
  const brief = {
    symbol: observation.symbol,
    fetchedAt: observation.fetchedAt,
    threshold: observation.threshold,
    market: observation.market,
    peers: observation.peers,
    series: observation.series,
    news: observation.news ?? [],
    observationId: observation.observationId,
  };
  const lines = [
    'You are the market analyst of Solana Intelligence. You receive one frozen observation and answer with ONE JSON object and nothing else.',
    '',
    `Schema: {"schema":"${SCHEMA}","symbol":"<symbol>","hypothesis":"<one paragraph, no digits>","blocks":[block...],"commands":[command...]}`,
    'Block types:',
    '  {"id":"b1","type":"text","content":"<hypothesis or conclusion, never numbers>"}',
    `  {"id":"b2","type":"metric","source_ref":"<one of: ${ALLOWED_REFS.filter(r=>resolveMetric(observation,r)).join(', ')}>"}`,
    '  {"id":"b3","type":"chart","variant":"bar","source_ref":"obs:series"}',
    'Commands (max 2): {"type":"focus_asset","symbol":"<same symbol>"} | {"type":"open_widget","widget":"asset_evidence"} | {"type":"filter_market","filter":"all"|"surge"}',
    '',
    'Rules you must obey:',
    '1. Never write a number in a text block. Every numeric claim must be a metric block using an allowed source_ref.',
    '2. Use only source_refs listed above. Unknown refs are rejected and the investigation fails.',
    '3. Base the hypothesis strictly on the observation; if the evidence is insufficient, say so in a text block.',
    '4. No trading advice, no price targets, no recommendations to buy or sell. Observation and evidence only.',
    '5. Write hypothesis and text blocks in English.',
    '6. Output JSON only, no prose, no markdown fences.',
    '7. News and insights are host context. Do not quote numbers from them and do not treat them as price evidence.',
  ];
  if (trigger) {
    lines.push(
      '',
      'Recognition trigger (host-observed, real):',
      canonicalJson({
        id: trigger.id,
        symbol: trigger.symbol,
        type: trigger.type,
        magnitude: trigger.magnitude,
        quality: trigger.quality,
        reason: trigger.reason,
        firstSeen: trigger.firstSeen,
        lastSeen: trigger.lastSeen,
      }),
      '',
      'You were dispatched because this trigger was recognized. Assess whether the frozen observation supports it. If the evidence is insufficient, say so. Do not invent numbers.',
    );
  }
  lines.push('', 'Observation:', canonicalJson(brief));
  return lines.join('\n');
}

export async function investigate(symbol, {
  trigger = null,
  autonomous = false,
  owner = null,
  reasoningEffort = 'medium',
  maxOutputTokens = DEFAULT_MAX_OUTPUT_TOKENS,
  timeoutMs = 120_000,
} = {}) {
  const startedAt = new Date().toISOString();
  const observation = await buildObservation(symbol);
  if (!observation) {
    const error = new Error('unknown_asset');
    error.code = 'unknown_asset';
    throw error;
  }

  const prompt = buildPrompt(observation, trigger);
  const promptDigest = digest(prompt);
  const config = await loadAgentConfig();
  const idempotencyKey = deriveIdempotencyKey(observation.observationId, prompt, config.model);
  const runId = `run_${digest({ observationId: observation.observationId, promptDigest, startedAt }).slice(0, 16)}`;

  const base = {
    owner, runId,
    kind: autonomous ? 'auto' : 'investigation',
    autonomous,
    event: trigger ?? null,
    symbol,
    observationId: observation.observationId,
    observation,
    promptDigest,
    idempotencyKey,
    startedAt,
  };

  // max_inflight=1 on the domain: serialize agent runs instead of queueing at the router.
  return runExclusive(async () => {
    try {
      const completion = await completeAgent(prompt, {
        maxOutputTokens,
        idempotencyKey,
        timeoutMs,
        reasoningEffort,
      });
      const document = compileInvestigation(completion.text, observation);
      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - Date.parse(startedAt);
      const record = {
        ...base,
        status: 'completed',
        completedAt,
        durationMs,
        responseId: completion.id,
        route: completion.route,
        principal: completion.principal,
        model: completion.model,
        usage: completion.usage,
        document,
      };
      const file = await appendRun(record);
      return {
        runId, file, route: completion.route, principal: completion.principal,
        model: completion.model, usage: completion.usage, durationMs, document, observation,
      };
    } catch (error) {
      const record = {
        ...base,
        status: 'failed',
        completedAt: new Date().toISOString(),
        error: error instanceof Error ? `${error.code ?? 'error'}: ${error.message}`.slice(0, 400) : String(error),
      };
      await appendRun(record).catch(() => {});
      throw error;
    }
  });
}
