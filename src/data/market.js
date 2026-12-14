import {me} from '../presence.js';
const getJson = async url => {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail || body?.error || res.statusText;
    throw new Error(`${res.status} ${detail}`.trim());
  }
  return body;
};

export const fetchSnapshot = () => getJson('/api/market');
export const fetchEvidence = symbol => getJson(`/api/market/${encodeURIComponent(symbol)}`);
export const fetchHealth = () => getJson('/api/health');
export const fetchGlobal = () => getJson('/api/global');
export const fetchEvents = () => getJson('/api/events');
export const fetchAssetDetail = symbol => getJson(`/api/asset/${encodeURIComponent(symbol)}`);
export const fetchRuns = symbol => getJson(`/api/runs/${encodeURIComponent(symbol)}`);
export const fetchAbout = symbol => getJson(`/api/about/${encodeURIComponent(symbol)}`);
export const fetchAutonomy = () => getJson('/api/autonomy');

export const fetchInvestigation = async symbol => {
  const res = await fetch('/api/analyst/investigate', {
    method: 'POST',
    headers: { 'x-si-owner':me.value?.handle ?? '', 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ symbol }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail || body?.error || res.statusText;
    throw new Error(`${res.status} ${detail}`.trim());
  }
  return body;
};

export const fetchChat = async ({ message, symbol }) => {
  const res = await fetch('/api/analyst/chat', {
    method: 'POST',
    headers: { 'x-si-owner':me.value?.handle ?? '', 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ message, symbol }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail || body?.error || res.statusText;
    throw new Error(`${res.status} ${detail}`.trim());
  }
  return body;
};

export const fetchChatStream = async ({ message, symbol }, onStage) => {
  const res = await fetch('/api/analyst/chat', {
    method: 'POST',
    headers: { 'x-si-owner':me.value?.handle ?? '', 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify({ message, symbol, stream: true }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = body?.detail || body?.error || res.statusText;
    throw new Error(`${res.status} ${detail}`.trim());
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    // A proxy or preview server may not stream; the JSON response is still valid.
    return res.json();
  }
  if (!res.body) throw new Error('Response stream unavailable');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result = null;
  let failure = null;

  const consume = chunk => {
    for (const line of chunk.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw) continue;
      let event;
      try { event = JSON.parse(raw); } catch { continue; }
      if (event.type === 'stage') onStage?.(event);
      else if (event.type === 'result') result = event.result;
      else if (event.type === 'error') failure = event;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n\n')) >= 0) {
      consume(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
    }
  }
  if (buffer.trim()) consume(buffer);
  if (failure) {
    const error = new Error(failure.error || 'chat_failed');
    error.code = failure.code ?? null;
    throw error;
  }
  if (!result) throw new Error('Response stream ended without a result');
  return result;
};
