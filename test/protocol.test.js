import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, transition, visibleAssets, isSurge } from '../src/protocol.js';

const assets = Object.freeze([
  { symbol: 'SOL', rvol: 1.8, current_price: 59.8 },
  { symbol: 'JUP', rvol: 3.2, current_price: 0.2 },
  { symbol: 'RAY', rvol: 2, current_price: 1.2 },
].map(Object.freeze));

const evidence = (symbol, rvol = 3.2) => ({
  symbol,
  name: `${symbol} token`,
  rvol,
  price: symbol === 'JUP' ? 0.2 : 59.8,
  change24h: 1.4,
  fetchedAt: '2026-12-08T20:00:00.000Z',
  source: 'coingecko:pro-api',
  liquidityUsd: 12_000_000,
  volumeLast24h: 34_000_000,
  volumeAvg7d: 10_000_000,
  sources: ['https://pro-api.coingecko.com/api/v3/coins/jupiter-exchange-solana'],
});

const apply = (state, command) => transition(state, command, assets);
const begin = (symbol = 'JUP', requestId = 'r1') => apply(initialState(), { type: 'start_investigation', symbol, requestId });
const resolve = (state, requestId = 'r1', symbol = 'JUP', rvol = 3.2) =>
  apply(state, { type: 'resolve_investigation', requestId, finding: evidence(symbol, rvol) });

test('focus preserves the full market and rejects unknown asset', () => {
  const base = initialState();
  const next = apply(base, { type: 'focus_asset', symbol: 'JUP' });
  assert.equal(next.focus, 'JUP');
  assert.equal(visibleAssets(next, assets).length, 3);
  assert.equal(base.focus, null);
  assert.throws(() => apply(base, { type: 'focus_asset', symbol: 'FAKE' }));
});

test('filter uses the shared strict threshold and resets focus', () => {
  const next = apply(begin(), { type: 'filter_market', filter: 'surge' });
  assert.equal(next.focus, null);
  assert.equal(next.phase, 'observing');
  assert.deepEqual(visibleAssets(next, assets).map(a => a.symbol), ['JUP', 'RAY']);
  assert.equal(isSurge({ rvol: 2 }), true);
  assert.equal(isSurge({ rvol: 1.99 }), false);
  assert.equal(isSurge({ rvol: null }), false);
});

test('investigation resolves into timestamped evidence and widget atomically', () => {
  const pending = begin();
  const done = resolve(pending);
  assert.equal(pending.phase, 'investigating');
  assert.equal(done.phase, 'finding');
  assert.equal(done.focus, 'JUP');
  assert.equal(done.finding.symbol, 'JUP');
  assert.equal(done.finding.rvol, 3.2);
  assert.equal(done.finding.source, 'coingecko:pro-api');
  assert.equal(done.finding.fetchedAt, '2026-12-08T20:00:00.000Z');
  assert.equal(done.finding.anomaly, true);
  assert.equal(done.finding.threshold, 2);
  assert.deepEqual(done.widgets, ['volume_surge', 'asset_evidence']);
  assert.equal(visibleAssets(done, assets).length, 3);
});

test('normal volume is not an anomaly', () => {
  const done = resolve(begin('SOL'), 'r1', 'SOL', 1.2);
  assert.equal(done.finding.anomaly, false);
});

test('evidence without provenance or timestamp is rejected', () => {
  const pending = begin();
  const { source, ...noSource } = evidence('JUP');
  assert.throws(() => apply(pending, { type: 'resolve_investigation', requestId: 'r1', finding: noSource }));
  const { fetchedAt, ...noTime } = evidence('JUP');
  assert.throws(() => apply(pending, { type: 'resolve_investigation', requestId: 'r1', finding: noTime }));
  assert.throws(() => apply(pending, { type: 'resolve_investigation', requestId: 'r1', finding: { ...evidence('JUP'), rvol: NaN } }));
  assert.equal(pending.finding, null);
});

test('evidence for another symbol cannot attach', () => {
  assert.throws(() => resolve(begin('JUP'), 'r1', 'SOL'));
});

test('unknown or stale result cannot attach to another focus', () => {
  assert.throws(() => resolve(begin(), 'wrong'));
  const selected = apply(begin(), { type: 'focus_asset', symbol: 'SOL' });
  assert.throws(() => resolve(selected));
  assert.equal(selected.finding, null);
});

test('supersession rejects an old receipt', () => {
  const next = apply(begin(), { type: 'start_investigation', symbol: 'SOL', requestId: 'r2' });
  assert.throws(() => resolve(next, 'r1'));
  assert.equal(resolve(next, 'r2', 'SOL').finding.symbol, 'SOL');
});

test('evidence cannot be opened before a finding; close/reopen is idempotent', () => {
  assert.throws(() => apply(initialState(), { type: 'open_widget', widget: 'asset_evidence' }));
  const done = resolve(begin());
  const closed = apply(done, { type: 'close_widget', widget: 'asset_evidence' });
  assert.equal(closed.finding.symbol, 'JUP');
  const reopened = apply(closed, { type: 'open_widget', widget: 'asset_evidence' });
  assert.deepEqual(apply(reopened, { type: 'open_widget', widget: 'asset_evidence' }).widgets, reopened.widgets);
});

test('reset and change focus invalidate prior evidence', () => {
  const done = resolve(begin());
  for (const command of [{ type: 'reset_view' }, { type: 'focus_asset', symbol: 'SOL' }]) {
    const next = apply(done, command);
    assert.equal(next.finding, null);
    assert.equal(next.phase, 'observing');
    assert.ok(!next.widgets.includes('asset_evidence'));
  }
});

test('failure clears pending state without inventing evidence', () => {
  const next = apply(begin(), { type: 'fail_investigation', requestId: 'r1', error: 'upstream 502' });
  assert.equal(next.phase, 'error');
  assert.equal(next.error, 'upstream 502');
  assert.equal(next.finding, null);
  assert.equal(next.investigation, null);
});

test('snapshot marks the surface ready and drops focus on delisted assets', () => {
  const ready = apply(initialState(), { type: 'apply_snapshot', fetchedAt: '2026-12-08T20:00:00.000Z' });
  assert.equal(ready.status, 'ready');
  assert.equal(ready.fetchedAt, '2026-12-08T20:00:00.000Z');
  const focused = apply(ready, { type: 'focus_asset', symbol: 'RAY' });
  const gone = transition(focused, { type: 'apply_snapshot', fetchedAt: '2026-12-08T20:01:00.000Z' }, [assets[0]]);
  assert.equal(gone.focus, null);
});

test('market error is recorded and never rendered as data', () => {
  const failed = apply(initialState(), { type: 'market_error', error: '502 upstream' });
  assert.equal(failed.status, 'error');
  assert.equal(failed.error, '502 upstream');
  assert.equal(failed.finding, null);
});

test('no trading, arbitrary HTML, invalid filter, forged evidence or empty request', () => {
  const base = initialState();
  for (const command of [
    { type: 'trade' },
    { type: 'open_widget', widget: 'html' },
    { type: 'filter_market', filter: 'other' },
    { type: 'resolve_investigation', requestId: 'r1', finding: {} },
    { type: 'start_investigation', symbol: 'SOL', requestId: '' },
  ]) assert.throws(() => apply(base, command));
});
