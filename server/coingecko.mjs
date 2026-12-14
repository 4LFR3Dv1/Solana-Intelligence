import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { recordTrace } from './trace.mjs';

const BASE = process.env.COINGECKO_BASE_URL || 'https://pro-api.coingecko.com/api/v3';
const KEY = process.env.COINGECKO_API_KEY || '';
const CATEGORY = process.env.COINGECKO_CATEGORY || 'solana-ecosystem';
const UNIVERSE_SIZE = Number(process.env.COINGECKO_UNIVERSE || 60);
const DEEP_SIZE = Number(process.env.COINGECKO_DEEP || 12);
const EXCLUDED = new Set(['USDT', 'USDC', 'USDS', 'DAI', 'FDUSD', 'PYUSD', 'USDE', 'WBTC', 'WETH', 'EURC', 'USDD', 'TUSD']);

export const SURGE_THRESHOLD = 2;
export const MOMENTUM_THRESHOLD = 4;
export const EVENT_TTL_MISSES = 3;

const cache = new Map();
const inflight = new Map();

function cached(key, ttlMs, load, meta = null) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) {
    if (meta?.endpoint) {
      recordTrace({
        endpoint: meta.endpoint,
        query: meta.query ?? null,
        status: 200,
        ms: 0,
        cache: 'cache',
        assetId: meta.assetId ?? null,
      });
    }
    return hit.value;
  }
  if (inflight.has(key)) return inflight.get(key);
  const promise = load().then(value => {
    cache.set(key, { at: Date.now(), value });
    return value;
  }).finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

let active = 0;
const queue = [];
async function slot() {
  if (active >= 4) await new Promise(resolve => queue.push(resolve));
  active++;
}
function release() {
  active--;
  const next = queue.shift();
  if (next) next();
}

export async function cg(path, params = {}, meta = {}) {
  if (!KEY) throw new Error('COINGECKO_API_KEY is not configured');
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const query = url.searchParams.toString();
  await slot();
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: { 'x-cg-pro-api-key': KEY, accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      recordTrace({
        endpoint: path,
        query,
        status: res.status,
        ms: Date.now() - started,
        cache: 'live',
        assetId: meta.assetId ?? null,
        error: body.slice(0, 120),
      });
      throw new Error(`CoinGecko ${res.status} ${path}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    recordTrace({
      endpoint: path,
      query,
      status: res.status,
      ms: Date.now() - started,
      cache: 'live',
      assetId: meta.assetId ?? null,
    });
    return data;
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith('CoinGecko ')) {
      recordTrace({
        endpoint: path,
        query,
        status: 0,
        ms: Date.now() - started,
        cache: 'live',
        assetId: meta.assetId ?? null,
        error: String(error?.message ?? error).slice(0, 120),
      });
    }
    throw error;
  } finally {
    release();
  }
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round = (n, digits = 2) => (Number.isFinite(n) ? Number(n.toFixed(digits)) : null);
const downsample = (values, size = 28) => {
  if (!Array.isArray(values) || !values.length) return [];
  const count = Math.min(size, values.length);
  // Sample both endpoints, including the latest price. Preserve sub-cent prices.
  return Array.from({length:count},(_,i)=>values[Math.round(i*(values.length-1)/Math.max(1,count-1))]);
};

export function scoreOf({ change24h, rvol }) {
  const momentum = clamp(Number(change24h) || 0, -10, 10) * 0.15;
  const volume = clamp((Number(rvol) || 1) - 1, 0, 3) * 1.1;
  return Number(clamp(5 + momentum + volume, 0, 10).toFixed(2));
}

export function signalOf(rvol) {
  if (!Number.isFinite(rvol)) return 'NORMAL';
  if (rvol >= SURGE_THRESHOLD) return 'SURGE';
  if (rvol <= 1) return 'QUIET';
  return 'NORMAL';
}

export function stablePrice() {
  return cached('wallet-tether',60000,async()=>{
    const data=await cg('/simple/price',{ids:'tether',vs_currencies:'usd',include_last_updated_at:true,include_24hr_change:true});
    return {id:'tether',symbol:'USDT',price:data.tether.usd,change24h:data.tether.usd_24h_change,observedAt:new Date(data.tether.last_updated_at*1000).toISOString()};
  });
}
export async function markets() {
  return cached('markets', 60_000, async () => {
    const rows = await cg('/coins/markets', {
      vs_currency: 'usd',
      category: CATEGORY,
      per_page: 100,
      page: 1,
      price_change_percentage: '1h,24h,7d,30d',
      sparkline: 'true',
    });
    return rows
      .filter(row => {
        const symbol = (row.symbol || '').toUpperCase();
        const name = row.name || '';
        if (EXCLUDED.has(symbol)) return false;
        if (/usd|stable/i.test(symbol) || /usd|stable/i.test(name)) return false;
        if (/wrapped|bridged/i.test(name)) return false;
        if (['WSOL', 'CBBTC', 'WBTC', 'WETH'].includes(symbol)) return false;
        return true;
      })
      .sort((a, b) => (b.total_volume ?? 0) - (a.total_volume ?? 0))
      .slice(0, UNIVERSE_SIZE)
      .map(row => ({
        id: row.id,
        symbol: (row.symbol || '').toUpperCase(),
        name: row.name,
        price: row.current_price,
        observedAt: row.last_updated || new Date().toISOString(),
        change1h: row.price_change_percentage_1h_in_currency,
        change24h: row.price_change_percentage_24h,
        change7d: row.price_change_percentage_7d_in_currency,
        change30d: row.price_change_percentage_30d_in_currency,
        marketCap: row.market_cap,
        fdv: row.fully_diluted_valuation,
        volume24h: row.total_volume,
        rank: row.market_cap_rank,
        ath: row.ath,
        athChange: row.ath_change_percentage,
        circulating: row.circulating_supply,
        totalSupply: row.total_supply,
        maxSupply: row.max_supply,
        sparkline: downsample(row.sparkline_in_7d?.price ?? [], 96),
        image: row.image,
      }));
  }, {
    endpoint: '/coins/markets',
    query: `vs_currency=usd&category=${CATEGORY}&per_page=100`,
  });
}

export async function rvolOf(id) {
  return cached(`rvol:${id}`, 10 * 60_000, async () => {
    const data = await cg(`/coins/${id}/market_chart`, {
      vs_currency: 'usd',
      days: 30,
      interval: 'daily',
    }, { assetId: id });
    const points = (data.total_volumes || []).filter(([, v]) => Number.isFinite(v) && v > 0);
    const closed = points.length && points[points.length - 1][0] > Date.now() - 86_400_000
      ? points.slice(0, -1)
      : points;
    const volumes = closed.map(([, v]) => v);
    if (volumes.length < 8) return null;
    const last = volumes[volumes.length - 1];
    const prior = volumes.slice(-8, -1);
    const avg = prior.reduce((sum, v) => sum + v, 0) / prior.length;
    if (!avg) return null;
    return {
      rvol: Number((last / avg).toFixed(3)),
      volumeLast24h: last,
      volumeAvg7d: Number(avg.toFixed(2)),
      series: (data.total_volumes || []).slice(-15),
      basis: 'last closed 24h vs previous 7-day average',
    };
  }, {
    endpoint: `/coins/${id}/market_chart`,
    query: 'vs_currency=usd&days=30&interval=daily',
    assetId: id,
  });
}

const NATIVE_SOLANA = { solana: 'So11111111111111111111111111111111111111112' };

export async function liquidityOf(id) {
  return cached(`liquidity:${id}`, 5 * 60_000, async () => {
    let address = NATIVE_SOLANA[id] || null;
    if (!address) {
      const coin = await cg(`/coins/${id}`, {
        localization: 'false',
        tickers: 'false',
        market_data: 'false',
        community_data: 'false',
        developer_data: 'false',
        sparkline: 'false',
      }, { assetId: id });
      address = coin?.platforms?.solana || null;
    }
    if (!address) return null;
    const onchain = await cg(`/onchain/networks/solana/tokens/${address}`, {}, { assetId: id });
    const attrs = onchain?.data?.attributes;
    if (!attrs) return null;
    return {
      address,
      reserveUsd: Number(attrs.total_reserve_in_usd) || null,
      volume24hUsd: Number(attrs.volume_usd?.h24) || null,
    };
  }, {
    endpoint: `/coins/${id}`,
    query: 'localization=false&tickers=false&market_data=false',
    assetId: id,
  });
}

export async function snapshot() {
  const rows = await markets();
  const deep = new Set(rows.slice(0, DEEP_SIZE).map(row => row.id));

  const settled = await Promise.allSettled(rows.map(async row => {
    if (!deep.has(row.id)) {
      return {
        ...row,
        rvol: null,
        volumeAvg7d: null,
        liquidityUsd: null,
        tokenAddress: null,
        score: scoreOf({ change24h: row.change24h, rvol: null }),
        signal: 'NORMAL',
      };
    }
    const [rvol, liquidity] = await Promise.all([
      rvolOf(row.id).catch(() => null),
      liquidityOf(row.id).catch(() => null),
    ]);
    const rv = rvol?.rvol ?? null;
    return {
      ...row,
      rvol: rv,
      volumeAvg7d: rvol?.volumeAvg7d ?? null,
      liquidityUsd: liquidity?.reserveUsd ?? null,
      tokenAddress: liquidity?.address ?? null,
      score: scoreOf({ change24h: row.change24h, rvol: rv }),
      signal: signalOf(rv),
    };
  }));

  const assets = settled.filter(s => s.status === 'fulfilled').map(s => s.value);
  const degraded = rows.filter((_, i) => settled[i].status === 'rejected').map(r => r.symbol);
  const reference = assets.find(a => a.id === 'solana') || assets[0] || null;

  return {
    source: 'coingecko-pro-api',
    baseUrl: BASE,
    fetchedAt: new Date().toISOString(),
    universe: { category: CATEGORY, size: assets.length, deep: Math.min(DEEP_SIZE, assets.length) },
    thresholds: { surge: SURGE_THRESHOLD, momentum: MOMENTUM_THRESHOLD },
    reference: reference ? { symbol: reference.symbol, price: reference.price, change24h: reference.change24h } : null,
    assets,
    degraded,
  };
}

export async function evidence(symbol) {
  const snap = await snapshot();
  const asset = snap.assets.find(a => a.symbol === symbol);
  if (!asset) return null;
  const chart = await rvolOf(asset.id).catch(() => null);
  return {
    id: asset.id,
    symbol: asset.symbol,
    name: asset.name,
    price: asset.price,
    change24h: asset.change24h,
    change7d: asset.change7d,
    change30d: asset.change30d,
    rvol: chart?.rvol ?? null,
    threshold: SURGE_THRESHOLD,
    anomaly: Number.isFinite(chart?.rvol) ? chart.rvol >= SURGE_THRESHOLD : false,
    score: asset.score,
    liquidityUsd: asset.liquidityUsd,
    tokenAddress: asset.tokenAddress,
    volumeLast24h: chart?.volumeLast24h ?? null,
    volumeAvg7d: chart?.volumeAvg7d ?? null,
    volumeSeries: chart?.series ?? [],
    fetchedAt: snap.fetchedAt,
    sources: [
      `${BASE}/coins/${asset.id}`,
      `${BASE}/coins/${asset.id}/market_chart?vs_currency=usd&days=30&interval=daily`,
      asset.tokenAddress ? `${BASE}/onchain/networks/solana/tokens/${asset.tokenAddress}` : null,
    ].filter(Boolean),
  };
}


function buildVolumeProfile(week, buckets = 18) {
  const prices = week?.prices ?? [];
  const volumes = week?.total_volumes ?? [];
  if (!prices.length || !volumes.length) return [];
  const points = prices
    .map((point, index) => ({ price: Number(point[1]), volume: Number(volumes[index]?.[1] ?? 0) }))
    .filter(point => Number.isFinite(point.price) && point.volume > 0);
  if (!points.length) return [];
  const min = Math.min(...points.map(point => point.price));
  const max = Math.max(...points.map(point => point.price));
  const step = (max - min || 1) / buckets;
  const bins = Array.from({ length: buckets }, (_, index) => ({ price: min + step * (index + 0.5), volume: 0 }));
  for (const point of points) {
    const index = Math.min(buckets - 1, Math.max(0, Math.floor((point.price - min) / step)));
    bins[index].volume += point.volume;
  }
  return bins.map(bin => ({ price: Number(bin.price.toPrecision(6)), volume: Math.round(bin.volume) }));
}

const escapeRegex = text => String(text ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cleanText = text => String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220);

/** Real headlines and insights for one asset; host context, never invented. */
export async function newsFor(asset) {
  if (!asset?.id) return [];
  const [news, insights] = await Promise.all([
    cached(`news:${asset.id}`, 5 * 60_000, async () => {
      const data = await cg('/news', { per_page: 8, page: 1, coin_id: asset.id }, { assetId: asset.id });
      return Array.isArray(data) ? data : data?.data ?? [];
    }, { endpoint: '/news', query: `coin_id=${asset.id}&per_page=8`, assetId: asset.id }),
    cached('insights', 5 * 60_000, async () => {
      const data = await cg('/insights', { per_page: 20, page: 1 }, { assetId: asset.id });
      return Array.isArray(data) ? data : data?.data ?? [];
    }, { endpoint: '/insights', query: 'per_page=20&page=1', assetId: asset.id }),
  ]);

  const related = item => {
    if (Array.isArray(item?.related_coin_ids) && item.related_coin_ids.includes(asset.id)) return true;
    const text = `${item?.title ?? ''} ${item?.description ?? ''}`;
    return new RegExp(`\\b(${escapeRegex(asset.symbol)}|${escapeRegex(asset.name)})\\b`, 'i').test(text);
  };

  const entries = [
    ...news.slice(0, 5).map(item => ({
      kind: 'news',
      title: cleanText(item.title),
      url: item.url ?? null,
      source: item.source_name ?? item.author ?? 'CoinGecko',
      publishedAt: item.posted_at ?? item.updated_at ?? null,
    })),
    ...insights.filter(related).slice(0, 3).map(item => ({
      kind: 'insight',
      title: cleanText(item.title),
      url: null,
      source: 'CoinGecko Insights',
      publishedAt: item.posted_at ?? null,
    })),
  ];

  return entries
    .filter(entry => entry.title)
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, 6);
}

export async function aboutFor(symbol) {
  return cached(`about:${symbol}`, 10 * 60_000, async () => {
    const snap = await snapshot();
    const asset = snap.assets.find(a => a.symbol === symbol);
    if (!asset) return null;
    const info = await coinInfo(asset.id).catch(() => null);
    if (!info) return null;
    return {
      symbol,
      about: {
        description: (info.description?.en || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 900),
        categories: (info.categories ?? []).filter(Boolean).slice(0, 6),
        genesis: info.genesis_date ?? null,
        hashing: info.hashing_algorithm ?? null,
        platforms: Object.keys(info.platforms ?? {}).filter(Boolean).slice(0, 4),
        homepage: info.links?.homepage?.[0] ?? null,
        whitepaper: info.links?.whitepaper ?? null,
        github: info.links?.repos_url?.github?.[0] ?? null,
        twitter: info.links?.twitter_screen_name ?? null,
        developer: info.developer_data ? {
          stars: info.developer_data.stars ?? null,
          forks: info.developer_data.forks ?? null,
          subscribers: info.developer_data.subscribers ?? null,
          commits4w: info.developer_data.commit_count_4_weeks ?? null,
        } : null,
        community: info.community_data ? {
          twitter: info.community_data.twitter_followers ?? null,
          reddit: info.community_data.reddit_subscribers ?? null,
        } : null,
      },
    };
  });
}

export async function globalContext() {
  return cached('global', 5 * 60_000, async () => {
    const [global, trending] = await Promise.all([
      cg('/global'),
      cg('/search/trending').catch(() => ({ coins: [] })),
    ]);
    const data = global?.data ?? {};
    return {
      fetchedAt: new Date().toISOString(),
      marketCap: data.total_market_cap?.usd ?? null,
      volume24h: data.total_volume?.usd ?? null,
      btcDominance: data.market_cap_percentage?.btc ?? null,
      ethDominance: data.market_cap_percentage?.eth ?? null,
      activeCryptos: data.active_cryptocurrencies ?? null,
      markets: data.markets ?? null,
      marketCapChange24h: data.market_cap_change_percentage_24h_usd ?? null,
      trending: (trending.coins ?? []).slice(0, 6).map(({ item }) => ({
        id: item.id,
        symbol: (item.symbol || '').toUpperCase(),
        name: item.name,
        rank: item.market_cap_rank,
        thumb: item.thumb,
        change24h: item.data?.price_change_percentage_24h?.usd ?? null,
      })),
    };
  }, { endpoint: '/global', query: 'global + search/trending' });
}

/** General market headlines and insights; no wallet, no asset filter. */
export async function marketNews() {
  const [news, insights] = await Promise.all([
    cached('news:market', 5 * 60_000, async () => {
      const data = await cg('/news', { per_page: 8, page: 1 });
      return Array.isArray(data) ? data : data?.data ?? [];
    }, { endpoint: '/news', query: 'per_page=8' }),
    cached('insights:market', 5 * 60_000, async () => {
      const data = await cg('/insights', { per_page: 20, page: 1 });
      return Array.isArray(data) ? data : data?.data ?? [];
    }, { endpoint: '/insights', query: 'per_page=20' }),
  ]);
  const entries = [
    ...news.slice(0, 5).map(item => ({
      kind: 'news',
      title: cleanText(item.title),
      url: item.url ?? null,
      source: item.source_name ?? item.author ?? 'CoinGecko',
      publishedAt: item.posted_at ?? item.updated_at ?? null,
    })),
    ...insights.slice(0, 3).map(item => ({
      kind: 'insight',
      title: cleanText(item.title),
      url: null,
      source: 'CoinGecko Insights',
      publishedAt: item.posted_at ?? null,
    })),
  ];
  return entries
    .filter(entry => entry.title)
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, 6);
}

export async function coinInfo(id) {
  return cached(`info:${id}`, 10 * 60_000, () => cg(`/coins/${id}`, {
    localization: 'false',
    tickers: 'false',
    market_data: 'false',
    community_data: 'true',
    developer_data: 'true',
    sparkline: 'false',
  }));
}
export async function assetDetail(symbol) {
  return cached(`detail:${symbol}`, 5 * 60_000, () => assetDetailUncached(symbol));
}

async function assetDetailUncached(symbol) {
  const snap = await snapshot();
  const asset = snap.assets.find(a => a.symbol === symbol);
  if (!asset) return null;

  const [ohlc, pools, tickers] = await Promise.all([
    cg(`/coins/${asset.id}/ohlc`, { vs_currency: 'usd', days: 7 }).catch(() => []),
    asset.tokenAddress
      ? cg(`/onchain/networks/solana/tokens/${asset.tokenAddress}/pools`, { page: 1 }).catch(() => null)
      : Promise.resolve(null),
    cg(`/coins/${asset.id}/tickers`, { include_exchange_logo: 'false', page: 1, order: 'volume_desc' }).catch(() => null),
  ]);

  const poolRows = (pools?.data ?? []).slice(0, 10).map(pool => ({
    name: pool.attributes?.name,
    dex: pool.relationships?.dex?.data?.id ?? null,
    reserveUsd: Number(pool.attributes?.reserve_in_usd) || null,
    volume24h: Number(pool.attributes?.volume_usd?.h24) || null,
    priceChange24h: Number(pool.attributes?.price_change_percentage?.h24) || null,
    basePrice: Number(pool.attributes?.base_token_price_usd) || null,
  }));

  const tickerRows = (tickers?.tickers ?? []).slice(0, 10).map(t => ({
    exchange: t.market?.name,
    pair: `${t.base}/${t.target}`,
    price: t.last,
    volume: t.volume,
    trust: t.trust_score ?? null,
    spread: t.bid_ask_spread_percentage ?? null,
  }));

  const [chart, info, week] = await Promise.all([
    rvolOf(asset.id).catch(() => null),
    coinInfo(asset.id).catch(() => null),
    cg(`/coins/${asset.id}/market_chart`, { vs_currency: 'usd', days: 7 }).catch(() => null),
  ]);
  const volumeProfile = buildVolumeProfile(week);

  const about = info ? {
    description: (info.description?.en || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 900),
    categories: (info.categories ?? []).filter(Boolean).slice(0, 6),
    genesis: info.genesis_date ?? null,
    hashing: info.hashing_algorithm ?? null,
    platforms: Object.keys(info.platforms ?? {}).filter(Boolean).slice(0, 4),
    homepage: info.links?.homepage?.[0] ?? null,
    whitepaper: info.links?.whitepaper ?? null,
    github: info.links?.repos_url?.github?.[0] ?? null,
    twitter: info.links?.twitter_screen_name ?? null,
    developer: info.developer_data ? {
      stars: info.developer_data.stars ?? null,
      forks: info.developer_data.forks ?? null,
      subscribers: info.developer_data.subscribers ?? null,
      commits4w: info.developer_data.commit_count_4_weeks ?? null,
    } : null,
    community: info.community_data ? {
      twitter: info.community_data.twitter_followers ?? null,
      reddit: info.community_data.reddit_subscribers ?? null,
    } : null,
  } : null;

  return {
    fetchedAt: new Date().toISOString(),
    asset,
    about,
    rvol: chart?.rvol ?? asset.rvol ?? null,
    volumeAvg7d: chart?.volumeAvg7d ?? null,
    volumeSeries: (chart?.series ?? []).slice(-14),
    ohlc: (ohlc ?? []).slice(-60),
    volumeProfile,
    pools: poolRows,
    tickers: tickerRows,
    sources: [
      `${BASE}/coins/${asset.id}`,
      `${BASE}/coins/${asset.id}/ohlc?vs_currency=usd&days=7`,
      `${BASE}/coins/${asset.id}/tickers`,
      asset.tokenAddress ? `${BASE}/onchain/networks/solana/tokens/${asset.tokenAddress}/pools` : null,
    ].filter(Boolean),
  };
}

/* ---------- recognition engine ---------- */

const registry = new Map();
let sweep = 0;

/** Reads recent observations from the run journal to detect liquidity displacement. */
async function journalObservations(symbol) {
  return cached(`journal:${symbol}`, 60_000, async () => {
    const dir = join(process.cwd(), '.si', 'runs');
    try {
      const files = (await readdir(dir)).filter(name => name.endsWith('.jsonl')).sort().slice(-3);
      const found = [];
      for (const file of files) {
        const lines = (await readFile(join(dir, file), 'utf8')).trim().split('\n');
        for (const line of lines) {
          try {
            const record = JSON.parse(line);
            const observation = record.observation;
            if (observation?.symbol === symbol && Number.isFinite(observation?.market?.liquidityUsd)) {
              found.push({ at: record.startedAt ?? record.completedAt, liquidityUsd: observation.market.liquidityUsd });
            }
          } catch { /* skip malformed line */ }
        }
      }
      return found;
    } catch {
      return [];
    }
  });
}

function candidateEvents(asset, liquidityHistory) {
  const events = [];
  if (Number.isFinite(asset.rvol) && asset.rvol >= SURGE_THRESHOLD) {
    events.push({
      type: 'volume_surge',
      magnitude: asset.rvol,
      quality: Number(clamp((asset.rvol - SURGE_THRESHOLD) / 3, 0, 1).toFixed(3)),
      reason: { rvol: asset.rvol, volumeLast24h: asset.volumeLast24h, volumeAvg7d: asset.volumeAvg7d },
    });
  }
  if (Number.isFinite(asset.change24h) && Math.abs(asset.change24h) >= MOMENTUM_THRESHOLD) {
    events.push({
      type: 'momentum',
      magnitude: Math.abs(asset.change24h),
      quality: Number(clamp((Math.abs(asset.change24h) - MOMENTUM_THRESHOLD) / 12, 0, 1).toFixed(3)),
      reason: { change24h: asset.change24h, direction: asset.change24h > 0 ? 'up' : 'down' },
    });
  }
  const history = liquidityHistory.filter(point => Date.now() - Date.parse(point.at) < 24 * 3600_000);
  if (history.length && Number.isFinite(asset.liquidityUsd)) {
    const previous = history[0];
    const delta = (asset.liquidityUsd - previous.liquidityUsd) / previous.liquidityUsd;
    if (Math.abs(delta) >= 0.2) {
      events.push({
        type: 'liquidity_shift',
        magnitude: Number((Math.abs(delta) * 100).toFixed(2)),
        quality: Number(clamp((Math.abs(delta) - 0.2) / 0.6, 0, 1).toFixed(3)),
        reason: { from: previous.liquidityUsd, to: asset.liquidityUsd, delta: Number((delta * 100).toFixed(2)) },
      });
    }
  }
  return events;
}

export async function events() {
  sweep += 1;
  const snap = await snapshot();
  const results = [];

  for (const asset of snap.assets) {
    const liquidityHistory = await journalObservations(asset.symbol).catch(() => []);
    const candidates = candidateEvents(asset, liquidityHistory);

    for (const candidate of candidates) {
      const key = `${asset.symbol}:${candidate.type}`;
      const existing = registry.get(key);
      const entry = {
        id: `evt_${asset.symbol}_${candidate.type}`,
        symbol: asset.symbol,
        name: asset.name,
        type: candidate.type,
        magnitude: candidate.magnitude,
        quality: candidate.quality,
        price: asset.price,
        change24h: asset.change24h,
        score: asset.score,
        reason: candidate.reason,
        firstSeen: existing?.firstSeen ?? new Date().toISOString(),
        lastSeen: new Date().toISOString(),
        sweep,
      };
      registry.set(key, { event: entry, misses: 0, firstSeen: entry.firstSeen });
      results.push(entry);
    }

    // age events that stopped being recognised
    for (const [key, value] of registry) {
      if (!key.startsWith(`${asset.symbol}:`)) continue;
      if (candidates.some(candidate => key === `${asset.symbol}:${candidate.type}`)) continue;
      value.misses += 1;
      if (value.misses >= EVENT_TTL_MISSES) registry.delete(key);
    }
  }

  return {
    fetchedAt: snap.fetchedAt,
    sweep,
    ttl: EVENT_TTL_MISSES,
    thresholds: { surge: SURGE_THRESHOLD, momentum: MOMENTUM_THRESHOLD, liquidity: 20 },
    events: results.sort((a, b) => b.quality - a.quality),
    registrySize: registry.size,
  };
}

export function configured() {
  return { key: Boolean(KEY), baseUrl: BASE, category: CATEGORY, universe: UNIVERSE_SIZE, deep: DEEP_SIZE };
}
