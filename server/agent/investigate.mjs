import { buildObservation, canonicalJson, digest } from './context.mjs';
import { compileInvestigation, SCHEMA } from './compile.mjs';
import { deriveIdempotencyKey, completeAgent, loadAgentConfig } from '../agent.mjs';
import { appendRun } from './journal.mjs';
import { runExclusive } from './queue.mjs';

const MAX_OUTPUT_TOKENS = 1600;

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

export function buildPrompt(observation) {
  const brief = {
    symbol: observation.symbol,
    fetchedAt: observation.fetchedAt,
    threshold: observation.threshold,
    market: observation.market,
    peers: observation.peers,
    series: observation.series,
    observationId: observation.observationId,
  };
  return [
    'You are the market analyst of Solana Intelligence. You receive one frozen observation and answer with ONE JSON object and nothing else.',
    '',
    `Schema: {"schema":"${SCHEMA}","symbol":"<symbol>","hypothesis":"<one paragraph, no digits>","blocks":[block...],"commands":[command...]}`,
    'Block types:',
    '  {"id":"b1","type":"text","content":"<hypothesis or conclusion, never numbers>"}',
    `  {"id":"b2","type":"metric","source_ref":"<one of: ${ALLOWED_REFS.join(', ')}>"}`,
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
    '',
    'Observation:',
    canonicalJson(brief),
  ].join('\n');
}

export async function investigate(symbol) {
  const startedAt = new Date().toISOString();
  const observation = await buildObservation(symbol);
  if (!observation) {
    const error = new Error('unknown_asset');
    error.code = 'unknown_asset';
    throw error;
  }

  const prompt = buildPrompt(observation);
  const promptDigest = digest(prompt);
  const config = await loadAgentConfig();
  const idempotencyKey = deriveIdempotencyKey(observation.observationId, prompt, config.model);
  const runId = `run_${digest({ observationId: observation.observationId, promptDigest, startedAt }).slice(0, 16)}`;

  const base = {
    runId,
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
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        idempotencyKey,
        timeoutMs: 90_000,
      });
      const document = compileInvestigation(completion.text, observation);
      const record = {
        ...base,
        status: 'completed',
        completedAt: new Date().toISOString(),
        responseId: completion.id,
        route: completion.route,
        principal: completion.principal,
        model: completion.model,
        usage: completion.usage,
        document,
      };
      const file = await appendRun(record);
      return { runId, file, route: completion.route, principal: completion.principal, usage: completion.usage, document, observation };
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
