import test from 'node:test';
import assert from 'node:assert/strict';
import { curveAt, tangent } from '../src/flow/curve.js';
import { describeMove, describeSignal, describeReceipt } from '../src/flow/speech.js';
import {
  change,
  drawdownSeries,
  series,
  correlation,
  strongest,
  lanes,
  markers,
  peerAverage,
  relativeSeries,
} from '../src/flow/series.js';

test('the risk preview keeps gaps and uses the same peak and paired intervals as a report', () => {
  const values = [40, 50, 100, null, 75, 80, 72, 90, 90, 100, 120];
  assert.equal(drawdownSeries(values.slice(1)), null);
  const { points, summary } = drawdownSeries(values);
  assert.deepEqual(points.slice(0, 5), [0, 0, 0, null, -25]);
  assert.equal(summary.pairedIntervals, 8);
  assert.equal(summary.maxDrawdownPct.toFixed(2), '-28.00');
  assert.equal(summary.worstLossPct.toFixed(2), '-10.00');
});

test('speech respects voice, direction, flat prices and missing samples', () => {
  assert.equal(describeMove('SOL', null, 'Brief'), '');
  assert.equal(describeMove('SOL', 0, 'Brief'), 'SOL was flat this interval.');
  assert.match(describeMove('SOL', -0.001, 'Beginner'), /down by under 0.01%/);
  assert.match(
    describeMove('SOL', 1.45, 'Analytical', true),
    /SOL \+1.45% · largest historical interval move/,
  );
  assert.match(describeMove('SOL', -3.2, 'Brief', true), /SOL went down 3.20%/);
});
test('spoken alerts require evidence and use the same event fields as the market panel', () => {
  assert.equal(
    describeSignal({ type: 'volume_surge', reason: { rvol: 2.1 } }),
    'Volume is 2.10× the seven-day average',
  );
  assert.equal(describeSignal({ type: 'momentum', reason: { change24h: -8 } }), '-8.00% over 24h');
  assert.equal(describeSignal({ type: 'liquidity_shift', reason: { delta: 11 } }), 'Liquidity +11.00%');
  assert.equal(describeSignal({ type: 'momentum', reason: {} }), '');
  assert.equal(describeSignal({ type: 'volume_surge', reason: { rvol: Infinity } }), '');
});

test('Network markers and speech use recorded outcomes and distinguish missing delivery', () => {
  const record = {
    kind: 'strategy',
    coin: 'solana',
    symbol: 'SOL',
    at: 100,
    strategy: { name: 'Turnover', value: 2.6, unit: '×', met: true, threshold: 2 },
  };
  assert.match(describeReceipt(record, 'Analytical'), /2.60× ≥ 2×/);
  const payment = { ...record, kind: 'dataPurchase', microUSDC: 5000 };
  assert.equal(describeReceipt(payment), '');
  assert.match(describeReceipt({ ...payment, signature: 'tx' }), /0.005 USDC confirmed. Data missing/);
  assert.equal(markers([record, payment], { id: 'solana' }, 0, 110).length, 2);
});
test('the replay tip follows the samples continuously without inventing peaks', () => {
  const values = [24, 26, 35, 35, 30, 29, 4, 21];
  const n = values.length - 1;
  values.forEach((v, i) => assert.equal(curveAt(values, i / n), v));
  for (let i = 0; i < n; i++) {
    const a = values[i],
      b = values[i + 1];
    let prev = a;
    for (let j = 1; j <= 100; j++) {
      const v = curveAt(values, (i + j / 100) / n);
      assert.ok(v >= Math.min(a, b) && v <= Math.max(a, b));
      assert.ok((v - prev) * (b - a) >= 0);
      prev = v;
    }
  }
  assert.ok(tangent(values, 1) > 0);
  assert.ok(tangent(values, 5) < 0);
  assert.equal(tangent(values, 6), 0);
  const h = 1e-6;
  for (let i = 1; i < n; i++) {
    const left = (values[i] - curveAt(values, (i - h) / n)) / h;
    const right = (curveAt(values, (i + h) / n) - values[i]) / h;
    assert.ok(Math.abs(left - right) < 0.001);
  }
});

test('replay leaves missing intervals empty and lone quotes at the end', () => {
  const v = [10, 14, null, 16, 18];
  for (const t of [0.3, 0.5, 0.65]) assert.equal(curveAt(v, t), null);
  assert.equal(curveAt(v, 0.125), 12);
  assert.equal(curveAt(v, 0.875), 17);
  assert.equal(curveAt([], 1), null);
  assert.equal(curveAt([17], 0.999), null);
  assert.equal(curveAt([17], 1), 17);
});

test('comparison starts at equal value and shares a scale across price ranges without bridging gaps', () => {
  const pair = relativeSeries([100, 120, 110, 90], [0.25, 0.5, null, 0.125]);
  assert.deepEqual(pair, { values: [100, 200, null, 50], low: 50, high: 200 });
  assert.equal(relativeSeries([1, 2, 3], [1, 2]), null);
  assert.equal(relativeSeries([1, 2, 3], [0, 2, 4]), null);
  assert.equal(relativeSeries([1, null, 3], [10, 11, null]), null);
});

test('peer comparisons exclude the selected coin by id, unmatched time grids and missing intervals', () => {
  const active = { asset: { id: 'solana' }, values: [1, 2] };
  const peers = [
    structuredClone(active),
    { asset: { id: 'missing' }, values: [null, 2] },
    { asset: { id: 'short' }, values: [1, 2, 3] },
  ];
  assert.equal(peerAverage(peers, active, 1), null);
  peers.push({ asset: { id: 'peer' }, values: [4, 3] });
  assert.equal(peerAverage(peers, active, 1), -25);
  assert.equal(peerAverage(peers, active, 0), null);
});
import { geometry } from '../src/flow/paint.js';

const a = {
  id: 'asset-a',
  symbol: 'A',
  sparkline: [1, 2, 3, 5, 3, 6, 8, 6, 7, 9, 11, 8, 10, 13],
  price: 10,
  volume24h: 10,
};
const b = {
  id: 'asset-b',
  symbol: 'B',
  sparkline: a.sparkline.map((v) => v * 0.001),
  price: 0.008,
  volume24h: 50,
};
const c = {
  id: 'asset-c',
  symbol: 'C',
  sparkline: a.sparkline.map((v) => 1 / v),
  price: 0.1,
  volume24h: 150,
};

test('Market Flow uses ordered observed prices and leaves invalid intervals empty', () => {
  assert.deepEqual(series(a, 1), [10, 13, 10]);
  assert.deepEqual(series({ sparkline: [1, NaN, 0, -2, Infinity], price: 2 }, 7), [
    1,
    null,
    null,
    null,
    null,
    2,
  ]);
  assert.deepEqual(series({ price: 1 }, 7), [1]);
  assert.equal(change(1, 0), null);
  assert.equal(strongest([2, null, 4, 4]), null);
  assert.deepEqual(strongest([1, 1.5, 1, 4], 2), { index: 1, delta: 50 });
});
test('Market Flow compares log returns independently of quote scale and ignores the separate quote', () => {
  const prices = [...a.sparkline, 13];
  assert.ok(Math.abs(correlation(prices, [...b.sparkline, 100000]) - 1) < 1e-10);
  assert.ok(Math.abs(correlation(prices, [...c.sparkline, 0]) + 1) < 1e-10);
  for (const empty of [
    [],
    prices.slice(0, -1),
    prices.map(() => 4),
    prices.map((v, i) => (i % 2 ? v : null)),
  ])
    assert.equal(correlation(prices, empty), null);
  assert.equal(correlation(prices.slice(0, 8), prices.slice(0, 8)), null);
});
test('Market Flow retains the selected asset and ranks correlated peers without changing the source list', () => {
  const assets = [c, b, a];
  const visible = lanes(assets, 'A', 7, 'Together', 2);
  assert.deepEqual(
    visible.map((l) => l.asset),
    [a, b],
  );
  assert.deepEqual(assets, [c, b, a]);
  assert.ok(visible[1].weight > visible[0].weight);
  assert.equal(lanes(assets, 'A', 7, 'Volume', 1)[0].asset, a);
  assert.deepEqual(lanes([], '', 7, 'Together', 6), []);
});
test('timeline excludes other coins and unsupported records, keeps real times for entries after a quote', () => {
  const items = [
    { coin: a.id, kind: 'paper', at: 55 },
    { coin: a.id, kind: 'swap', at: 111 },
    { coin: b.id, kind: 'move', at: 77 },
    { coin: a.id, kind: 'handoff', at: 63 },
    { symbol: 'A', kind: 'investigation', at: 40 },
  ];
  const events = markers(items, a, 10, 100, 115);
  assert.deepEqual(
    events.map((m) => m.record.at),
    [40, 55, 111],
  );
  assert.equal(events[1].fraction, 0.5);
  assert.equal(events[2].fraction, 1);
  assert.equal(markers(items, a, 50, 100).length, 1);
});
test('a flat series stays centered, with room for labels at mobile and desktop widths', () => {
  const flat = { ...a, sparkline: [2, 2, 2], price: 2 };
  const lines = lanes([flat], 'A', 7, 'Volume', 1);
  for (const w of [275, 390, 1440]) {
    const g = geometry(w, 320, lines);
    assert.equal(g.y(lines[0], 0, 2), 160);
    assert.ok(g.x(1) > g.x(0) && g.x(1) < w - 80);
  }
});
