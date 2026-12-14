import { buildObservation, buildMarketObservation, canonicalJson, digest, resolveMetric } from './context.mjs';
import { compileInvestigation, SCHEMA } from './compile.mjs';
import { deriveIdempotencyKey, completeAgent, loadAgentConfig } from '../agent.mjs';
import { appendRun } from './journal.mjs';
import { runExclusive } from './queue.mjs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { findAssetSymbol, resolveAssetSymbol } from '../../src/symbols.js';
import { isMarketQuestion } from '../../src/market-intent.js';
import { recentMemory } from './memory.mjs';
import { createTextBlockExtractor } from './stream.mjs';

async function lastCompletedRun() {
  const dir = join(process.cwd(), '.si', 'runs');
  const files = (await readdir(dir)).filter(name => name.endsWith('.jsonl')).sort();
  for (const file of files.reverse()) {
    const lines = (await readFile(join(dir, file), 'utf8')).trim().split('\n').reverse();
    for (const line of lines) {
      const record = JSON.parse(line);
      if (!record.owner && record.status === 'completed' && record.document) return record;
    }
  }
  return null;
}

// The chat schema asks for a paragraph plus blocks and commands; a high
// reasoning default can spend the whole budget before the JSON is emitted.
const MAX_OUTPUT_TOKENS = 6000;
const REASONING_EFFORT = 'low';
const CHAT_TIMEOUT_MS = 120_000;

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

export function resolveSymbol(message, assets, fallback) {
  return resolveAssetSymbol(message, assets, fallback);
}

const MARKET_REFS = [
  'obs:global.marketCap',
  'obs:global.volume24h',
  'obs:global.marketCapChange24h',
  'obs:global.btcDominance',
  'obs:global.assets',
  'obs:global.breadth',
  'obs:global.surges',
  'obs:global.topMover',
  'obs:global.topMoverChange',
  'obs:global.topGainer',
  'obs:global.topGainerChange',
  'obs:global.topLoser',
  'obs:global.topLoserChange',
  'obs:global.volumeLeader',
  'obs:global.volumeLeaderShare',
  'obs:global.events',
  'obs:series',
];

export function buildChatPrompt(observation, message, memory = [], market = false) {
  const brief = {
    symbol: observation.symbol,
    fetchedAt: observation.fetchedAt,
    threshold: observation.threshold,
    market: observation.market,
    peers: observation.peers,
    series: observation.series,
    news: observation.news ?? [],
    events: observation.events ?? [],
    observationId: observation.observationId,
  };
  const memoryBrief = (memory ?? []).slice(0, 4).map(entry => ({
    symbol: entry.symbol,
    type: entry.type,
    investigatedAt: entry.investigatedAt,
    status: entry.status,
    hypothesis: typeof entry.hypothesis === 'string' ? entry.hypothesis.slice(0, 180) : null,
  }));
  const refs = (market ? MARKET_REFS : ALLOWED_REFS).filter(r=>resolveMetric(observation,r));
  return [
    'You are the analyst living inside the Solana Intelligence island. The user is talking to you; answer as one continuous intelligence, not as a chatbot with a dashboard.',
    '',
    `Schema: {"schema":"${SCHEMA}","symbol":"<symbol>","hypothesis":"<one paragraph, no digits>","blocks":[block...],"commands":[command...]}`,
    'Block types:',
    '  {"id":"b1","type":"text","content":"<answer, never numbers>"}',
    `  {"id":"b2","type":"metric","source_ref":"<one of: ${refs.join(', ')}>"}`,
    '  {"id":"b3","type":"chart","variant":"bar","source_ref":"obs:series"}',
    market
      ? 'Commands: none for a market-wide answer.'
      : 'Commands (max 3): {"type":"focus_asset","symbol":"<same symbol>"} | {"type":"open_widget","widget":"asset_evidence"|"volume_surge"} | {"type":"filter_market","filter":"all"|"surge"}',
    '',
    'Rules you must obey:',
    '1. Never write a number in a text block. Every numeric claim must be a metric block using an allowed source_ref.',
    '2. Use only source_refs listed above; unknown refs fail the whole answer.',
    '3. If a metric value is null in the observation, omit that metric block. If series is empty, omit the chart block. Never invent a value.',
    '4. Answer the user message directly, in English, using only this observation. If the evidence is insufficient, say so. Keep text blocks under 120 words.',
    '5. No trading advice, no price targets, no buy or sell recommendations. Observation and evidence only.',
    '6. Output JSON only: no prose, no markdown fences.',
    '8. News and insights are host context. Do not quote numbers from them and do not treat them as price evidence.',
    ...(memoryBrief.length ? ['7. Host memory is a list of real autonomous investigations. Use it only when the user asks about past work; never invent past runs.'] : []),
    ...(market ? ['9. This is a market-wide observation. Use only global refs; do not discuss a single asset price or make a trading call.'] : []),
    '',
    `User message: ${String(message).slice(0, 400)}`,
    ...(memoryBrief.length ? ['', 'Host memory:', canonicalJson(memoryBrief)] : []),
    '',
    'Observation:',
    canonicalJson(brief),
  ].join('\n');
}

export function marketReading({market: data, symbol}, message) {
  const broad = symbol === 'MARKET';
  const delta = broad ? data.marketCapChange24h : data.change24h;
  const facts = [];
  if (Number.isFinite(delta)) {
    const subject = broad ? 'Total market value' : 'The price';
    const direction = delta === 0 ? 'was flat' : Math.abs(delta) < 0.5
      ? (delta > 0 ? 'edged up' : 'edged down') : (delta > 0 ? 'rose' : 'fell');
    facts.push(subject + ' ' + direction + ' over the past day.');
  }
  if (broad && Number.isFinite(data.breadth)) {
    facts.push(data.breadth > 50 ? 'Most tracked assets gained.' : 'At most half of tracked assets gained.');
  }
  if (!broad && Number.isFinite(data.rvol)) {
    const level = data.rvol < 1 ? 'below' : data.rvol > 1 ? 'above' : 'at';
    facts.push('Trading volume is ' + level + ' its seven-day average.');
  }
  if (/why|cause|reason|por que/i.test(message)) facts.push('These readings alone cannot establish the cause.');
  return facts.join(' ') || 'Here are the available market readings.';
}

export async function chat({ message, symbol, assets = [], onStage = null, owner = null, history = [], voice = "Brief" }) {
  if (typeof message !== 'string' || !message.trim()) {
    const error = new Error('message_required');
    error.code = 'message_required';
    throw error;
  }
  const named = findAssetSymbol(message, assets);
  const market = symbol === 'MARKET' || isMarketQuestion(message, named);
  const target = market ? 'MARKET' : (named ?? symbol ?? assets?.[0]?.symbol ?? 'SOL');

  // Recorded replay for UI development while the router reservation is held. Real past data, never invented.
  if (!owner && process.env.SI_REPLAY === '1') {
    const record = await lastCompletedRun();
    if (!record) {
      const error = new Error('no_recorded_run');
      error.code = 'no_recorded_run';
      throw error;
    }
    return { runId: record.runId, symbol: record.symbol, document: record.document, observation: record.observation, replay: true };
  }

  const observation = market ? await buildMarketObservation() : await buildObservation(target);
  if (!observation) {
    const error = new Error('unknown_asset');
    error.code = 'unknown_asset';
    throw error;
  }
  await onStage?.({
    stage: 'observation',
    symbol: target,
    observationId: observation.observationId,
    calls: observation.trace?.length ?? 0,
    headlines: observation.news?.length ?? 0,
  });

  const memory = owner ? history : await recentMemory(4).catch(() => []);
  const prompt = buildChatPrompt(observation, message, memory, market) + '\nPresentation: ' + ({
    Brief: 'One concise takeaway.', Analytical: 'Describe evidence and limitations.', Beginner: 'Explain terms in plain language.'
  })[voice];
  const config = await loadAgentConfig();
  const idempotencyKey = deriveIdempotencyKey(observation.observationId, prompt, config.model);
  const startedAt = new Date().toISOString();
  const runId = `chat_${digest({ observationId: observation.observationId, prompt: digest(prompt), startedAt }).slice(0, 16)}`;

  return runExclusive(async () => {
    try {
      await onStage?.({ stage: 'queued' });
      await onStage?.({ stage: 'router', model: config.model });
      const extractor = createTextBlockExtractor();
      const completion = await completeAgent(prompt, {
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        idempotencyKey,
        timeoutMs: CHAT_TIMEOUT_MS,
        reasoningEffort: REASONING_EFFORT,
        onDelta: delta => {
          const text = extractor.push(delta);
          if (!text || /\d/.test(text)) return;
          try { onStage?.({ stage: 'token', delta: text }); } catch { /* keep the run alive */ }
        },
      });
      const document = compileInvestigation(completion.text, observation);
      await onStage?.({ stage: 'compiled', blocks: document.blocks.length });
      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - Date.parse(startedAt);
      await appendRun({
        owner, runId, kind: 'chat', status: 'completed', message, symbol: target,
        observationId: observation.observationId, observation, promptDigest: digest(prompt),
        idempotencyKey, startedAt, completedAt, durationMs,
        responseId: completion.id, route: completion.route, principal: completion.principal,
        model: completion.model, usage: completion.usage, document,
      });
      return {
        runId, symbol: target, document, observation,
        route: completion.route, principal: completion.principal,
        model: completion.model, usage: completion.usage, durationMs,
      };
    } catch (error) {
      await appendRun({
        owner, runId, kind: 'chat', status: 'failed', message, symbol: target,
        observationId: observation.observationId, observation, startedAt, completedAt: new Date().toISOString(),
        idempotencyKey, error: error instanceof Error ? `${error.code ?? 'error'}: ${error.message}`.slice(0, 400) : String(error),
      }).catch(() => {});
      // A disconnected model cannot validate a narrative. Show only host-resolved facts.
      const refs=(market ? MARKET_REFS : ALLOWED_REFS).filter(r=>resolveMetric(observation,r)).slice(0,6);
      if(!refs.length) throw error;
      const document=compileInvestigation({
        schema:SCHEMA,symbol:observation.symbol,blocks:[
          {id:'notice',type:'text',content:marketReading(observation, message)},
          ...refs.map((source_ref,i)=>({id:'m'+i,type:'metric',source_ref}))
        ]
      },observation);
      return {symbol:target,runId,document,observation,model:'CoinGecko · evidence only',fallback:true};
    }
  });
}
