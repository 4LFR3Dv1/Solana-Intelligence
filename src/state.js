import { shallowRef, readonly, computed } from 'vue';
import { initialState, transition, visibleAssets } from './protocol.js';
import { fetchSnapshot, fetchInvestigation } from './data/market.js';

const current = shallowRef(initialState());
const assetsRef = shallowRef([]);

export const state = readonly(current);
export const assets = computed(() => assetsRef.value);
export const visible = computed(() => visibleAssets(current.value, assetsRef.value));
export const reference = computed(() => assetsRef.value.find(a => a.id === 'solana') || assetsRef.value[0] || null);

export function dispatch(command) {
  current.value = transition(current.value, command, assetsRef.value);
}

let timer = null;
let refreshing = false;

export async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const snapshot = await fetchSnapshot();
    assetsRef.value = Object.freeze(snapshot.assets.map(a => Object.freeze(a)));
    dispatch({ type: 'apply_snapshot', fetchedAt: snapshot.fetchedAt });
  } catch (error) {
    dispatch({ type: 'market_error', error: error instanceof Error ? error.message : String(error) });
  } finally {
    refreshing = false;
  }
}

export function start(intervalMs = 60_000) {
  if (timer) return;
  refresh();
  timer = setInterval(refresh, intervalMs);
}

export function stop() {
  clearInterval(timer);
  timer = null;
}

let sequence = 0;

/** Runs the analyst: host observations in, compiled document out. Numbers come from the observation, never from the model. */
export async function investigate(symbol) {
  const requestId = `run-${++sequence}`;
  dispatch({ type: 'start_investigation', symbol, requestId });
  try {
    const result = await fetchInvestigation(symbol);
    const market = result.observation?.market ?? {};
    dispatch({
      type: 'resolve_investigation',
      requestId,
      finding: {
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
        document: result.document ?? null,
        runId: result.runId ?? null,
        usage: result.usage ?? null,
      },
    });
  } catch (error) {
    dispatch({ type: 'fail_investigation', requestId, error: error instanceof Error ? error.message : String(error) });
  }
}
