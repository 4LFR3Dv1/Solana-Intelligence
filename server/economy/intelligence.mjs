import { createHash } from 'node:crypto';
import { correlation, drawdownSeries, strongest } from '../../src/flow/series.js';
import { check } from '../space.mjs';

export const digest = (input) => createHash('sha256').update(input).digest('hex');
export const catalog = Object.freeze({
  investigations: { name: 'Market investigation', amount: '50000', requires: ['coin'] },
  correlation: { name: 'Return correlation', amount: '15000', requires: ['coin', 'peer'] },
  liquidity: { name: 'Liquidity analysis', amount: '10000', requires: ['coin'] },
  risk: { name: 'Historical downside risk', amount: '25000', requires: ['coin'] },
});

export function parameters(service, body) {
  check(Object.hasOwn(catalog, service), 'Unknown service', 404);
  const fields = catalog[service].requires;
  check(
    body && typeof body === 'object' && Object.keys(body).length === fields.length,
    'Expected only ' + fields.join(', '),
  );
  const result = {};
  for (const field of fields) {
    check(typeof body[field] === 'string' && /^[a-z0-9_-]{1,100}$/.test(body[field]), 'Invalid ' + field);
    result[field] = body[field];
  }
  check(result.coin !== result.peer, 'Choose different assets');
  return result;
}

function observed(assets, id, now) {
  const a = assets.find((row) => row.id === id);
  check(a, 'Asset outside current universe', 404);
  const age = now - Date.parse(a.observedAt);
  check(
    age >= 0 && age < 300000 && Number.isFinite(a.price) && a.price > 0,
    'Fresh observation unavailable',
    503,
  );
  return a;
}
const history = (a) => (a.sparkline ?? []).map((x) => (Number.isFinite(x) && x > 0 ? x : null));
// Only derived findings leave the engine. No wallet, prompts, proprietary feed
// payloads, account preferences or private journal records are report inputs.
export async function investigate(service, request, { snapshot, liquidityOf, clock = Date.now }) {
  const { coin, peer } = parameters(service, request);
  const { assets } = await snapshot();
  const now = clock();
  const asset = observed(assets, coin, now);
  const prices = history(asset);
  const findings = {},
    limitations = [];
  const sources = [];
  function cite(a) {
    sources.push({
      provider: 'CoinGecko',
      coin: a.id,
      observedAt: a.observedAt,
      url: 'https://www.coingecko.com/en/coins/' + a.id,
      historyDigest: digest(JSON.stringify(history(a))),
    });
  }
  cite(asset);
  if (service === 'correlation') {
    const other = observed(assets, peer, now);
    cite(other);
    // Market Flow excludes the final live quote when comparing historical returns.
    const rho = correlation([...prices, asset.price], [...history(other), other.price]);
    check(Number.isFinite(rho), 'Insufficient aligned returns', 409);
    findings.correlation = { peer, coefficient: rho, method: 'Pearson correlation of paired log returns' };
    limitations.push(
      'The provider supplies ordered samples without individual timestamps. Alignment is approximate.',
    );
  }
  if (service === 'risk' || service === 'investigations') {
    const risk = drawdownSeries(prices)?.summary;
    if (risk) findings.downside = risk;
    else limitations.push('Too few paired prices for downside analysis.');
    limitations.push(
      'Downsampled seven-day prices may miss extremes. Historical losses do not predict future returns.',
    );
  }
  if (service === 'liquidity' || service === 'investigations') {
    const pool = asset.liquidityUsd == null ? await liquidityOf(coin).catch(() => null) : null;
    const reserve = asset.liquidityUsd ?? pool?.reserveUsd;
    const turnover = pool?.volume24hUsd ?? asset.volume24h;
    if (Number.isFinite(reserve) && reserve > 0 && Number.isFinite(turnover) && turnover >= 0) {
      findings.liquidity = {
        turnoverToReserve: turnover / reserve,
        volumeScope: pool?.volume24hUsd != null ? 'onchain' : 'aggregate',
      };
      sources.push({
        provider: 'CoinGecko on-chain',
        mint: asset.tokenAddress ?? pool?.address,
        retrievedAt: new Date(clock()).toISOString(),
      });
      limitations.push(
        'Volume divided by reported reserves is a turnover indicator, not executable depth or slippage.',
      );
    } else limitations.push('Volume or on-chain reserves unavailable.');
  }
  if (service === 'investigations') {
    const peak = strongest(prices);
    if (peak) findings.largestMove = { interval: peak.index, changePct: peak.delta };
    if (Number.isFinite(asset.rvol)) findings.volumeVsSevenDayMean = asset.rvol;
  }
  check(Object.keys(findings).length > 0, 'Insufficient evidence for this service', 409);
  return {
    version: 1,
    service,
    coin,
    symbol: asset.symbol,
    asOf: asset.observedAt,
    findings,
    sources,
    limitations,
  };
}
