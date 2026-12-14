import { createHash } from 'node:crypto';
import {
  snapshot, evidence, newsFor, globalContext, marketNews,
  events as recognitionEvents, SURGE_THRESHOLD,
} from '../coingecko.mjs';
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
  'obs:global.marketCap': { label: 'Market cap', unit: 'USD', path: a => a.marketCap, source: '/global' },
  'obs:global.volume24h': { label: 'Volume 24h', unit: 'USD', path: a => a.volume24h, source: '/global' },
  'obs:global.marketCapChange24h': { label: 'Market cap 24h', unit: '%', path: a => a.marketCapChange24h, source: '/global' },
  'obs:global.btcDominance': { label: 'BTC dominance', unit: '%', path: a => a.btcDominance, source: '/global' },
  'obs:global.assets': { label: 'Assets', unit: '', path: a => a.assets, source: '/coins/markets' },
  'obs:global.breadth': { label: 'Breadth', unit: '%', path: a => a.breadth, source: '/coins/markets' },
  'obs:global.surges': { label: 'Surges', unit: '', path: a => a.surges, source: '/coins/markets' },
  'obs:global.topMover': { label: 'Top mover', unit: '', path: a => a.topMover, source: '/coins/markets' },
  'obs:global.topMoverChange': { label: 'Top mover move', unit: '%', path: a => a.topMoverChange, source: '/coins/markets' },
  'obs:global.topGainer': { label: 'Top gainer', unit: '', path: a => a.topGainer, source: '/coins/markets' },
  'obs:global.topGainerChange': { label: 'Top gainer move', unit: '%', path: a => a.topGainerChange, source: '/coins/markets' },
  'obs:global.topLoser': { label: 'Top loser', unit: '', path: a => a.topLoser, source: '/coins/markets' },
  'obs:global.topLoserChange': { label: 'Top loser move', unit: '%', path: a => a.topLoserChange, source: '/coins/markets' },
  'obs:global.volumeLeader': { label: 'Volume leader', unit: '', path: a => a.volumeLeader, source: '/coins/markets' },
  'obs:global.volumeLeaderShare': { label: 'Volume share', unit: '%', path: a => a.volumeLeaderShare, source: '/coins/markets' },
  'obs:global.events': { label: 'Events', unit: '', path: a => a.events, source: '/coins/markets' },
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
      symbol, coin: asset.id,
      fetchedAt: snap.fetchedAt,
      market: {
        price: asset.price,
        change24h: round(asset.change24h),
        rvol: round(asset.rvol ?? detail?.rvol, 3),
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

/** A macro observation: breadth, dominance, movers, volume and real events. */
export async function buildMarketObservation() {
  const { value, trace } = await captureTrace(async () => {
    const [snap, global, headlines] = await Promise.all([
      snapshot(),
      globalContext(),
      marketNews().catch(() => []),
    ]);
    const priced = snap.assets.filter(asset => Number.isFinite(asset.change24h));
    const gainers = priced.filter(asset => asset.change24h > 0);
    const movers = [...priced].sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h));
    const top = movers[0] ?? null;
    const topGainer = gainers.length ? [...gainers].sort((a, b) => b.change24h - a.change24h)[0] : null;
    const topLoser = gainers.length !== priced.length ? [...priced].filter(a => a.change24h < 0).sort((a, b) => a.change24h - b.change24h)[0] ?? null : null;
    const surges = snap.assets.filter(asset => Number.isFinite(asset.rvol) && asset.rvol >= SURGE_THRESHOLD).length;
    const volumeLeader = [...snap.assets]
      .filter(asset => Number.isFinite(asset.volume24h))
      .sort((a, b) => b.volume24h - a.volume24h)[0] ?? null;
    const totalVolume = snap.assets.reduce((sum, asset) => sum + (asset.volume24h ?? 0), 0);
    const marketEvents = await recognitionEvents().catch(() => ({ events: [] }));
    const eventList = (marketEvents.events ?? []).slice(0, 3).map(event => ({
      id: event.id,
      symbol: event.symbol,
      type: event.type,
      magnitude: event.magnitude,
      quality: event.quality,
      lastSeen: event.lastSeen,
    }));

    const observation = {
      symbol: 'MARKET',
      fetchedAt: snap.fetchedAt,
      market: {
        marketCap: global.marketCap,
        volume24h: global.volume24h,
        marketCapChange24h: round(global.marketCapChange24h),
        btcDominance: round(global.btcDominance),
        assets: global.activeCryptos,
        breadth: priced.length ? round((gainers.length / priced.length) * 100) : null,
        surges,
        topMover: top?.symbol ?? null,
        topMoverChange: round(top?.change24h),
        topGainer: topGainer?.symbol ?? null,
        topGainerChange: round(topGainer?.change24h),
        topLoser: topLoser?.symbol ?? null,
        topLoserChange: round(topLoser?.change24h),
        volumeLeader: volumeLeader?.symbol ?? null,
        volumeLeaderShare: volumeLeader && totalVolume ? round((volumeLeader.volume24h / totalVolume) * 100) : null,
        events: eventList.length,
      },
      events: eventList,
      peers: movers.slice(0, 4).map(asset => ({
        symbol: asset.symbol,
        score: asset.score,
        rvol: asset.rvol,
        change24h: round(asset.change24h),
      })),
      series: [],
      news: headlines,
      sources: [
        '/global',
        '/coins/markets',
        '/news',
        '/insights',
      ],
      threshold: snap.thresholds?.surge ?? SURGE_THRESHOLD,
    };
    observation.observationId = `obs_${digest(observation).slice(0, 16)}`;
    return observation;
  });
  if (!value) return null;
  value.trace = normalizeTrace(trace, null);
  return value;
}

export function resolveMetric(observation, ref) {
  if (typeof ref !== 'string' || !Object.hasOwn(METRIC_REFS,ref)) return;
  if (!ref.startsWith(observation.symbol==='MARKET'?'obs:global.':'obs:market.')) return;
  const spec = METRIC_REFS[ref];
  if (!spec) return undefined;
  const value = spec.path(observation.market);
  if (value === null || value === undefined) return undefined;
  return { label: spec.label, unit: spec.unit, value, source: spec.source ?? null };
}
