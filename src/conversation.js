import { shallowRef, watch } from 'vue';
import { fetchChatStream } from './data/market.js';
import { assets as assetsRef, state, dispatch } from './state.js';
import { findAssetSymbol, resolveAssetSymbol } from './symbols.js';
import { isMarketQuestion } from './market-intent.js';

let STORAGE_KEY = '';
export function restoreConversation(handle){
  STORAGE_KEY='si:chat:v4:'+handle;
  try { sessionStorage.removeItem('si:chat:v3:'+handle); } catch {}
  try { sessionStorage.removeItem('si:chat:v2:'+handle); } catch {}
  messages.value=loadHistory();
  sequence=messages.value.length;
}

function loadHistory() {
  if (typeof sessionStorage === 'undefined') return [];
  try {
    const list = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list)
      ? list.filter(item => item && !item.streaming && (item.role === 'user' || item.role === 'agent')).slice(-12)
      : [];
  } catch {
    return [];
  }
}

export const messages = shallowRef([]);
export const sending = shallowRef(false);
export const pending = shallowRef(null);
let sequence = messages.value.length;

watch(messages, () => {
  if (!STORAGE_KEY || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.value.slice(-12)));
  } catch { /* storage is a convenience, not the source of truth */ }
});

export function clearConversation() {
  messages.value = [];
  sequence = 0;
  if (typeof sessionStorage !== 'undefined') {
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }
}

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
    durationMs: result.durationMs ?? null,
  };
};

export async function send(text, focus = null) {
  const message = String(text || '').trim();
  if (!message || sending.value) return;
  if (message.toLowerCase() === '/clear') {
    clearConversation();
    return;
  }
  const named = findAssetSymbol(message, assetsRef.value || []);
  const market = isMarketQuestion(message, named);
  const symbol = market ? 'MARKET' : (named ?? focus ?? state.value.focus ?? assetsRef.value?.[0]?.symbol ?? 'SOL');
  const requestId = `chat-${++sequence}`;

  const liveId = `s${sequence}`;
  messages.value = [
    ...messages.value,
    { id: `u${sequence}`, role: 'user', text: message },
    { id: liveId, role: 'agent', streaming: true, text: '' },
  ];
  pending.value = { symbol: market ? 'the market' : symbol, message };
  sending.value = true;
  if (!market) dispatch({ type: 'start_investigation', symbol, requestId });

  try {
    const stages = [];
    const result = await fetchChatStream({ message, symbol }, stage => {
      if (stage.stage === 'token') {
        const delta = stage.delta ?? '';
        if (!delta) return;
        messages.value = messages.value.map(item =>
          item.id === liveId ? { ...item, text: `${item.text ?? ''}${delta}` } : item,
        );
        return;
      }
      stages.push(stage);
      pending.value = { ...pending.value, stage };
    });
    messages.value = messages.value.map(item => item.id === liveId ? {
      ...item,
      streaming: false,
      symbol: result.document?.symbol ?? symbol,
      runId: result.runId,
      document: result.document,
      trace: result.observation?.trace ?? [],
      news: result.observation?.news ?? [],
      model: result.model ?? null,
      usage: result.usage ?? null,
      durationMs: result.durationMs ?? null,
      stages,
    } : item);
    if (!market) {
      try { dispatch({ type: 'resolve_investigation', requestId, finding: findingFrom(result, symbol) }); }
      catch { /* the answer is valid; a stale state command must not fail the chat */ }
      for (const command of result.document?.commands ?? []) {
        try { dispatch(command); } catch { /* the document is validated; unknown state changes are ignored */ }
      }
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    messages.value = messages.value.map(item => item.id === liveId
      ? { ...item, streaming: false, error: text }
      : item);
    if (!market) dispatch({ type: 'fail_investigation', requestId, error: text });
  } finally {
    sending.value = false;
    pending.value = null;
  }
}
