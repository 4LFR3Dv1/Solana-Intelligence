// CoinGecko provides an ordered seven-day sparkline, without per-point timestamps.
// Use a common relative grid, preserve gaps, and append the separately observed quote.
export const DAY = 86400000;
export const windows = [1, 3, 7];
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const price = (v) => (Number.isFinite(v) && v > 0 ? v : null);
export function series(asset, days) {
  const data = asset.sparkline ?? [];
  const count = Math.round((data.length * days) / 7);
  return [...data.slice(data.length - count).map(price), price(asset.price)];
}
export const change = (v, base) => (price(v) && price(base) ? 100 * (v / base - 1) : null);
// The public rule preview and the paid risk report share one calculation.
// Gaps preserve the last high but cannot count towards paired intervals.
export function drawdownSeries(prices) {
  let high = 0,
    maxDrawdownPct = 0,
    worstLossPct = 0,
    pairedIntervals = 0;
  const points = prices.map((p, i) => {
    if (!price(p)) return null;
    high = Math.max(high, p);
    const fall = change(p, high);
    maxDrawdownPct = Math.min(maxDrawdownPct, fall);
    const interval = change(p, prices[i - 1]);
    if (interval !== null) {
      pairedIntervals++;
      worstLossPct = Math.min(worstLossPct, interval);
    }
    return fall;
  });
  if (pairedIntervals < 8) return null;
  return { points, summary: { pairedIntervals, maxDrawdownPct, worstLossPct } };
}
// Project the comparison asset into the first asset's units at the window start.
// This keeps the existing price scale usable while equal returns have equal height.
export function relativeSeries(primary, other) {
  if (primary.length < 3 || primary.length !== other.length || !price(primary[0]) || !price(other[0]))
    return null;
  const values = other.map((v) => (price(v) ? price(primary[0] * (v / other[0])) : null));
  const paired = primary.filter((v, j) => price(v) && values[j]);
  if (paired.length < 2) return null;
  const valid = [...primary, ...values].filter(price);
  return { values, low: Math.min(...valid), high: Math.max(...valid) };
}
export function peerAverage(lines, selected, index) {
  if (change(selected.values[index], selected.values[index - 1]) === null) return null;
  const peers = lines
    .filter((line) => line.asset.id !== selected.asset.id && line.values.length === selected.values.length)
    .map((line) => change(line.values[index], line.values[index - 1]))
    .filter(Number.isFinite);
  return peers.length ? peers.reduce((sum, v) => sum + v, 0) / peers.length : null;
}
export function correlation(a, b) {
  // Compare paired log returns. Omit the separate latest quote, whose interval is unknown.
  if (a.length !== b.length) return null;
  let n = 0,
    mx = 0,
    my = 0,
    cov = 0,
    vx = 0,
    vy = 0;
  for (let i = 1; i < a.length - 1; i++) {
    if (![a[i], a[i - 1], b[i], b[i - 1]].every(price)) continue;
    const x = Math.log(a[i] / a[i - 1]),
      y = Math.log(b[i] / b[i - 1]);
    n++;
    const dx = x - mx,
      dy = y - my;
    mx += dx / n;
    my += dy / n;
    vx += dx * (x - mx);
    vy += dy * (y - my);
    cov += dx * (y - my);
  }
  if (n < 8 || vx <= 0 || vy <= 0) return null;
  return clamp(cov / Math.sqrt(vx * vy), -1, 1);
}
export function strongest(values, until = values.length - 1) {
  let best = null;
  for (let i = 1; i <= until; i++) {
    const delta = change(values[i], values[i - 1]);
    if (delta && Math.abs(delta) > Math.abs(best?.delta ?? 0)) best = { index: i, delta };
  }
  return best;
}

const colors = ['#b39aff', '#56e6c1', '#ffad7d', '#6cc4ff', '#ff87bb', '#e6d574'];
export function lanes(assets, focus, days, order, limit) {
  const root = assets.find((a) => a.symbol === focus) ?? assets[0];
  if (!root) return [];
  const base = series(root, days);
  const list = assets.map((a) => {
    const values = a === root ? base : series(a, days);
    const valid = values.filter(Boolean);
    return {
      asset: a,
      values,
      low: valid.length ? Math.min(...valid) : null,
      high: valid.length ? Math.max(...valid) : null,
      corr: a === root ? null : correlation(base, values),
      peak: strongest(values, values.length - 2),
    };
  });
  const score = (l) =>
    order === 'Together'
      ? (l.corr ?? -2)
      : order === 'Movers'
        ? Math.abs(l.asset.change24h ?? 0)
        : (l.asset.volume24h ?? 0);
  list.sort((a, b) => score(b) - score(a));
  const main = list.find((l) => l.asset === root);
  if (order === 'Together' || !list.slice(0, limit).includes(main))
    list.unshift(...list.splice(list.indexOf(main), 1));
  const visible = list.slice(0, limit);
  const volumes = visible.map((l) => Math.log1p(Math.max(0, l.asset.volume24h || 0)));
  const lo = Math.min(...volumes),
    hi = Math.max(...volumes);
  return visible.map((l, i) => ({
    ...l,
    color: colors[i % colors.length],
    weight: hi === lo ? 0.5 : (volumes[i] - lo) / (hi - lo),
    energy: clamp(Math.max(l.asset.rvol || 0, Math.abs(l.asset.change24h || 0) / 3) / 2, 0, 1),
  }));
}

export function markers(records, asset, start, end, cutoff = end) {
  const names = {
    move: 'Price alert',
    investigation: 'Research',
    paper: 'Paper trade',
    swap: 'Verified swap',
    strategy: 'Strategy check',
    dataPurchase: 'Data receipt',
  };
  return records
    .filter(
      (r) =>
        Object.hasOwn(names, r.kind) &&
        (r.coin ? r.coin === asset.id : r.symbol === asset.symbol) &&
        r.at >= start &&
        r.at <= cutoff,
    )
    .sort((a, b) => a.at - b.at)
    .map((r) => ({ fraction: Math.min(1, (r.at - start) / (end - start)), title: names[r.kind], record: r }));
}
