import { createHash } from 'node:crypto';
import { snapshot, evidence, newsFor } from '../coingecko.mjs';
import { captureTrace, normalizeTrace } from '../trace.mjs';

export const canonicalJson = (value) => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
};

export const digest = (value) => createHash('sha256').update(typeof value === 'string' ? value : canonicalJson(value)).digest('hex');

const round = (n, digits = 2) => (Number.isFinite(n) ? Number(n.toFixed(digits)) : null);

export const METRIC_REFS = {
  'obs:market.price': { label: 'Price', unit: 'USD', path: a => a.price, source: '/coins/markets' },
  'obs:market.change24h': { label: '24h change', unit: '%', path: a => a.change24h, source: '/coins/markets' },
  'obs:market.rvol': { label: 'RVOL', unit: 'x', path: a => a.rvol, source: '/coins/{id}/market_chart' },
  'obs:market.score': { label: 'Score', unit: '', path: a => a.score, source: '/coins/markets' },
  'obs:market.signal': { label: 'State', unit: '', path: a => a.signal, source: '/coins/markets' },
  'obs:market.volumeLast24h': { label: '24h volume', unit: 'USD', path: a => a.volumeLast24h, source: '/coins/{id}/market_chart' },
  'obs:market.volumeAvg7d': { label: '7d average', unit: 'USD', path: a => a.volumeAvg7d, source: '/coins/{id}/market_chart' },
  'obs:market.liquidityUsd': { label: 'Liquidity', unit: 'USD', path: a => a.liquidityUsd, source: '/onchain/networks/solana/tokens/{address}' },
  'obs:market.marketCap': { label: 'Market cap', unit: 'USD', path: a => a.marketCap, source: '/coins/markets' },
};

/** Freezes one market observation so the model can only reference what the host measured. */
export async function buildObservation(symbol) {
  let focalId = null;
  const { value, trace } = await captureTrace(async () => {
    const [snap, detail] = await Promise.all([snapshot(), evidence(symbol)]);
    const asset = snap.assets.find(a => a.symbol === symbol);
    if (!asset) return null;
    focalId = asset.id;
    const news = await newsFor(asset).catch(() => []);
    const peers = [...snap.assets]
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 4)
      .map(a => ({ symbol: a.symbol, score: a.score, rvol: a.rvol, change24h: round(a.change24h) }));

    const series = (detail?.volumeSeries ?? []).slice(-14).map(([t, usd]) => ({ t, usd: Math.round(usd) }));

    const observation = {
      symbol,
      fetchedAt: snap.fetchedAt,
      market: {
        price: asset.price,
        change24h: round(asset.change24h),
        rvol: round(asset.rvol, 3),
        score: asset.score,
        signal: asset.signal,
        volumeLast24h: asset.volumeLast24h ?? detail?.volumeLast24h ?? null,
        volumeAvg7d: asset.volumeAvg7d ?? detail?.volumeAvg7d ?? null,
        liquidityUsd: asset.liquidityUsd,
        marketCap: asset.marketCap,
        rank: asset.rank,
      },
      peers,
      series,
      news,
      sources: detail?.sources ?? [],
      threshold: snap.thresholds?.surge ?? 2,
    };
    observation.observationId = `obs_${digest(observation).slice(0, 16)}`;
    return observation;
  });
  if (!value) return null;
  value.trace = normalizeTrace(trace, focalId);
  return value;
}

export function resolveMetric(observation, ref) {
  const spec = METRIC_REFS[ref];
  if (!spec) return undefined;
  const value = spec.path(observation.market);
  if (value === null || value === undefined) return undefined;
  return { label: spec.label, unit: spec.unit, value, source: spec.source ?? null };
}
