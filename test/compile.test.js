import test from 'node:test';
import assert from 'node:assert/strict';
import { compileInvestigation, stripToJson, CompileError } from '../server/agent/compile.mjs';

const observation = {
  observationId: 'obs_test123',
  symbol: 'JUP',
  fetchedAt: '2026-12-08T20:00:00.000Z',
  market: {
    price: 0.2,
    change24h: -1.04,
    rvol: 0.75,
    score: 4.84,
    signal: 'QUIET',
    volumeLast24h: 41_200_000,
    volumeAvg7d: 54_800_000,
    liquidityUsd: 3_200_000,
    marketCap: 662_000_000,
    rank: 98,
  },
  peers: [{ symbol: 'RAY', score: 5.2, rvol: 0.7, change24h: 1.3 }],
  series: [{ t: 1796000000000, usd: 40_000_000 }, { t: 1796086400000, usd: 41_000_000 }],
  sources: ['https://pro-api.coingecko.com/api/v3/coins/jupiter-exchange-solana'],
  threshold: 2,
};

const doc = (overrides = {}) => ({
  schema: 'si.investigation.v1',
  symbol: 'JUP',
  hypothesis: 'Volume abaixo da média com preço estável indica rotação, não distribuição.',
  blocks: [
    { id: 'b1', type: 'text', content: 'Hipótese registrada.' },
    { id: 'b2', type: 'metric', source_ref: 'obs:market.rvol', label: 'Modelo não manda no rótulo' },
    { id: 'b3', type: 'chart', variant: 'bar', source_ref: 'obs:series' },
  ],
  commands: [{ type: 'focus_asset', symbol: 'JUP' }, { type: 'open_widget', widget: 'asset_evidence' }],
  ...overrides,
});

test('compiles a grounded investigation and resolves values from the host', () => {
  const compiled = compileInvestigation(doc(), observation, { now: () => '2026-12-08T20:01:00.000Z' });
  assert.equal(compiled.observationId, 'obs_test123');
  assert.equal(compiled.blocks[1].value, 0.75);
  assert.equal(compiled.blocks[1].label, 'RVOL');
  assert.equal(compiled.blocks[1].unit, 'x');
  assert.deepEqual(compiled.usedRefs, ['obs:market.rvol', 'obs:series']);
  assert.equal(compiled.compiledAt, '2026-12-08T20:01:00.000Z');
  assert.equal(compiled.blocks[2].points.length, 2);
});

test('rejects ungrounded numeric text and cross-scope metric references',()=>{
  assert.throws(()=>compileInvestigation(doc({hypothesis:'A 1000% gain'}),observation),/numeric_narrative/);
  assert.throws(()=>compileInvestigation(doc({blocks:[{type:'text',content:'Now $42'}]}),observation),/numeric_narrative/);
  assert.throws(()=>compileInvestigation(doc({blocks:[{type:'metric',source_ref:'obs:global.marketCap'}]}),observation),/source_ref_unknown/);
});

test('unknown source_ref fails the investigation instead of inventing a number', () => {
  const bad = doc({ blocks: [{ id: 'b1', type: 'metric', source_ref: 'obs:market.invented' }] });
  assert.throws(() => compileInvestigation(bad, observation), (error) => error instanceof CompileError && error.code === 'source_ref_unknown');
  const noRef = doc({ blocks: [{ id: 'b1', type: 'metric' }] });
  assert.throws(() => compileInvestigation(noRef, observation), (error) => error.code === 'source_ref_unknown');
});

test('evidence for another symbol is rejected', () => {
  assert.throws(() => compileInvestigation(doc({ symbol: 'SOL' }), observation), (error) => error.code === 'symbol_mismatch');
});

test('trading and arbitrary commands do not exist', () => {
  for (const command of [{ type: 'trade' }, { type: 'focus_asset', symbol: 'SOL' }, { type: 'open_widget', widget: 'html' }, { type: 'filter_market', filter: 'other' }]) {
    assert.throws(() => compileInvestigation(doc({ commands: [command] }), observation), (error) => ['command_unknown', 'command_symbol_mismatch', 'command_widget_invalid', 'command_filter_invalid'].includes(error.code));
  }
});

test('duplicate blocks, missing blocks and oversized text are rejected', () => {
  assert.throws(() => compileInvestigation(doc({ blocks: [
    { id: 'same', type: 'text', content: 'a' },
    { id: 'same', type: 'text', content: 'b' },
  ] }), observation), (error) => error.code === 'block_id_duplicate');
  assert.throws(() => compileInvestigation(doc({ blocks: [] }), observation), (error) => error.code === 'blocks_missing');
  assert.throws(() => compileInvestigation(doc({ blocks: [{ id: 'b1', type: 'text', content: 'x'.repeat(1400) }] }), observation), (error) => error.code === 'text_invalid');
});

test('parses fenced or chatty JSON but rejects non-JSON output', () => {
  const fenced = 'Aqui está:\n```json\n' + JSON.stringify(doc()) + '\n```';
  assert.equal(stripToJson(fenced).trim().endsWith('}'), true);
  assert.doesNotThrow(() => compileInvestigation(fenced, observation));
  assert.throws(() => compileInvestigation('sem json', observation), (error) => error.code === 'not_json');
});

test('chart without series or with foreign ref is rejected', () => {
  assert.throws(() => compileInvestigation(doc({ blocks: [{ id: 'b1', type: 'chart', source_ref: 'obs:peers' }] }), observation), (error) => error.code === 'source_ref_unknown');
  const empty = { ...observation, series: [] };
  assert.throws(() => compileInvestigation(doc({ blocks: [{ id: 'b1', type: 'chart', source_ref: 'obs:series' }] }), empty), (error) => error.code === 'series_empty');
});
