import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

/** Record one CoinGecko call in the trace of the current observation, if any. */
export function recordTrace(entry) {
  const trace = storage.getStore();
  if (!trace || trace.length >= 80) return;
  trace.push({ at: new Date().toISOString(), ...entry });
}

/** Run an operation with an isolated, in-memory call trace. */
export async function captureTrace(task) {
  const trace = [];
  const value = await storage.run(trace, () => task(trace));
  return { value, trace };
}

export function normalizeTrace(trace, assetId = undefined, limit = 24) {
  return (trace ?? [])
    .filter(entry => {
      if (assetId === null) return !entry.assetId;
      if (assetId === undefined) return true;
      return !entry.assetId || entry.assetId === assetId;
    })
    .slice(-limit)
    .map(entry => ({
      endpoint: entry.endpoint,
      query: entry.query ?? null,
      status: entry.status ?? null,
      ms: entry.ms ?? 0,
      cache: entry.cache ?? 'live',
      error: entry.error ?? null,
      at: entry.at,
    }));
}
