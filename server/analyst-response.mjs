// Only compiled market facts belong in the browser. Keep the full run server-side.
export function analystResponse({ document, observation, fallback }) {
  const { symbol, fetchedAt, blocks, commands, hypothesis } = document;
  const market = {};
  for (const key of ['price','change24h','rvol','liquidityUsd','volumeLast24h','volumeAvg7d']) {
    const value = observation?.market?.[key];
    if (Number.isFinite(value)) market[key] = value;
  }
  return {
    symbol,
    fallback: Boolean(fallback),
    observation: { market, fetchedAt },
    document: {
      symbol, fetchedAt, commands, hypothesis,
      blocks: blocks.map(({ id, type, content, label, unit, value, variant, points }) =>
        type === 'text' ? { id, type, content } :
        type === 'chart' ? { id, type, variant, points, source: 'CoinGecko' } :
        { id, type, label, unit, value, source: 'CoinGecko' }),
    },
  };
}
