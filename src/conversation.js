import { shallowRef } from 'vue';
import { fetchChat } from './data/market.js';
import { assets as assetsRef, state, dispatch } from './state.js';
import { resolveAssetSymbol } from './symbols.js';

export const messages = shallowRef([]);
export const sending = shallowRef(false);
let sequence = 0;

/** Same rule as the server: a named symbol or asset name wins, then focus, then the first asset. */
export function resolveSymbol(message, fallback = null) {
  return resolveAssetSymbol(message, assetsRef.value || [], fallback);
}

export const findingFrom = (result, symbol) => {
  const market = result.observation?.market ?? {};
  return {
    symbol: result.document?.symbol ?? symbol,
    name: symbol,
    rvol: market.rvol,
    price: market.price,
    change24h: market.change24h,
    liquidityUsd: market.liquidityUsd,
    volumeLast24h: market.volumeLast24h,
    volumeAvg7d: market.volumeAvg7d,
    source: 'si:analyst',
    fetchedAt: result.document?.fetchedAt ?? result.observation?.fetchedAt,
    sources: result.observation?.sources ?? [],
    trace: result.observation?.trace ?? [],
    news: result.observation?.news ?? [],
    observationId: result.observation?.observationId ?? null,
    model: result.model ?? null,
    document: result.document ?? null,
    runId: result.runId ?? null,
    usage: result.usage ?? null,
  };
};

export async function send(text) {
  const message = String(text || '').trim();
  if (!message || sending.value) return;
  const symbol = resolveSymbol(message, state.value.focus);
  const requestId = `chat-${++sequence}`;

  messages.value = [...messages.value, { id: `u${sequence}`, role: 'user', text: message }];
  sending.value = true;
  dispatch({ type: 'start_investigation', symbol, requestId });

  try {
    const result = await fetchChat({ message, symbol });
    messages.value = [...messages.value, {
      id: `a${sequence}`,
      role: 'agent',
      runId: result.runId,
      document: result.document,
    }];
    try { dispatch({ type: 'resolve_investigation', requestId, finding: findingFrom(result, symbol) }); }
    catch { /* the answer is valid; a stale state command must not fail the chat */ }
    for (const command of result.document?.commands ?? []) {
      try { dispatch(command); } catch { /* the document is validated; unknown state changes are ignored */ }
    }
  } catch (error) {
    messages.value = [...messages.value, {
      id: `e${sequence}`,
      role: 'agent',
      error: error instanceof Error ? error.message : String(error),
    }];
    dispatch({ type: 'fail_investigation', requestId, error: error instanceof Error ? error.message : String(error) });
  } finally {
    sending.value = false;
  }
}
