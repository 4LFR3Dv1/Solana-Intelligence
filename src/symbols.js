const escape = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isWord = (needle, haystack) => new RegExp(`\\b${escape(needle)}\\b`, 'i').test(haystack);

/**
 * Resolve the asset a chat message is about. Symbols and full asset names are
 * both valid ("MET" and "Meteora"); the most specific match wins, and the
 * focused asset is only a fallback when the message names nothing.
 */
export function findAssetSymbol(message, assets) {
  const text = String(message || '');
  const list = assets ?? [];
  if (!list.length) return null;

  const trimmed = text.trim().toLowerCase();
  const exact = list.find(asset =>
    asset.symbol?.toLowerCase() === trimmed || asset.name?.toLowerCase() === trimmed,
  );
  if (exact) return exact.symbol;

  const hits = [];
  for (const asset of list) {
    if (asset.symbol && isWord(asset.symbol, text)) {
      hits.push({ symbol: asset.symbol, weight: asset.symbol.length, score: asset.score ?? 0 });
    }
    if (asset.name && isWord(asset.name, text)) {
      hits.push({ symbol: asset.symbol, weight: asset.name.length, score: asset.score ?? 0 });
    }
  }
  if (hits.length) {
    hits.sort((a, b) => b.weight - a.weight || b.score - a.score);
    return hits[0].symbol;
  }

  return null;
}

export function resolveAssetSymbol(message, assets, fallback = null) {
  return findAssetSymbol(message, assets) ?? fallback ?? assets?.[0]?.symbol ?? null;
}
