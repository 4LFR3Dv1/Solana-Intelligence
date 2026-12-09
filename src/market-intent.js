const MARKET_PATTERN = /\b(market|market-wide|breadth|dominance|trending|top movers?|gainers?|losers?|overview|macro|summar(?:y|ise|ize)|portfolio|holdings?)\b/i;

/** A market-wide question is one that names no asset but asks about the field. */
export function isMarketQuestion(message, namedSymbol = null) {
  return !namedSymbol && MARKET_PATTERN.test(String(message ?? ''));
}
