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
    headers: { 'content-type': 'application/json', accept: 'application/json' },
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
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ message, symbol }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail || body?.error || res.statusText;
    throw new Error(`${res.status} ${detail}`.trim());
  }
  return body;
};
