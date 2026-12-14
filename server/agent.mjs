import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const AGENT_CONFIG = join(process.cwd(), '.si', 'agent.json');

let cachedConfig;

export async function verifiedBridge(config, env = process.env, request = fetch) {
  const endpoint = env.SI_AGENT_BRIDGE_URL || (!env.RAILWAY_ENVIRONMENT_ID && config.bridge_url);
  if (!endpoint) throw new Error('Analyst bridge unavailable');
  const url = new URL(endpoint);
  const local = !env.RAILWAY_ENVIRONMENT_ID && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  const internal = url.hostname.endsWith('.railway.internal');
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && (local || internal)))) {
    throw new Error('Invalid analyst bridge origin');
  }
  const response = await request(url.origin + '/healthz', {
    signal: AbortSignal.timeout(5000), redirect: 'error', cache: 'no-store',
  });
  const health = response.ok && await response.json();
  if (health?.status !== 'alive' || health.mode !== 'interactive' ||
      health.principal !== config.principal || health.route !== config.route ||
      !Array.isArray(health.models) || !health.models.includes(config.model)) {
    throw new Error('Analyst bridge identity mismatch');
  }
  return { ...config, bridge_url: url.origin };
}

export async function loadAgentConfig() {
  if (!cachedConfig) {
    cachedConfig = JSON.parse(await readFile(AGENT_CONFIG, 'utf8'));
  }
  return cachedConfig;
}

export function parseSse(raw) {
  const frames = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (!data) continue;
    if (data === '[DONE]') {
      frames.push({ type: 'done' });
      continue;
    }
    try {
      frames.push(JSON.parse(data));
    } catch {
      // Ignore non-JSON keepalive lines.
    }
  }
  return frames;
}

export function terminalResponse(frames) {
  const terminal = frames.filter((frame) =>
    ['response.completed', 'response.incomplete', 'response.failed'].includes(frame.type),
  );
  return terminal.at(-1) ?? null;
}

export function responseText(response) {
  const parts = [];
  for (const item of response?.output ?? []) {
    for (const content of item?.content ?? []) {
      if (content?.type === 'output_text' && typeof content.text === 'string') {
        parts.push(content.text);
      }
    }
  }
  return parts.join('');
}

/**
 * Idempotency key bound to the immutable input, never to wall-clock time.
 * The bridge turns this into its `call_id`: a retry of the same input replays
 * the settled call instead of charging a second inference.
 */
export function deriveIdempotencyKey(observationId, prompt, model) {
  return 'si-' + createHash('sha256').update(`${observationId}\n${model}\n${prompt}`).digest('hex').slice(0, 40);
}

async function readSse(response, onDelta) {
  const reader = response.body?.getReader();
  if (!reader) return parseSse(await response.text());
  const decoder = new TextDecoder();
  const frames = [];
  let buffer = '';
  const handleLine = line => {
    const clean = line.replace(/\r$/, '');
    if (!clean.startsWith('data:')) return;
    const data = clean.slice(5).trim();
    if (!data) return;
    if (data === '[DONE]') {
      frames.push({ type: 'done' });
      return;
    }
    try {
      const frame = JSON.parse(data);
      frames.push(frame);
      if (frame?.type === 'response.output_text.delta' && typeof frame.delta === 'string') {
        try { onDelta(frame.delta); } catch { /* the caller can stop rendering without stopping the run */ }
      }
    } catch {
      // Ignore non-JSON keepalive lines.
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      handleLine(buffer.slice(0, index));
      buffer = buffer.slice(index + 1);
    }
  }
  if (buffer) handleLine(buffer);
  return frames;
}

async function post(prompt, config, { callId, maxOutputTokens, timeoutMs, recoverOnly = false, reasoningEffort = null, onDelta = null }) {
  const body = {
    model: config.model,
    input: [
      {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: prompt }],
      },
    ],
    max_output_tokens: maxOutputTokens,
    stream: true,
    store: false,
    ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
  };
  const headers = {
    Authorization: `Bearer ${process.env[config.bridge_token_env]}`,
    'Content-Type': 'application/json',
    'Idempotency-Key': callId,
  };
  if (recoverOnly) headers['X-LLMR-Recover-Only'] = '1';
  try {
    const response = await fetch(`${config.bridge_url}/v1/responses`, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      const detail = await response.text();
      const error = new Error(`LLMRouter bridge ${response.status}: ${detail.slice(0, 300)}`);
      error.status = response.status;
      throw error;
    }
    if (onDelta) return readSse(response, onDelta);
    return parseSse(await response.text());
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error(`LLMRouter bridge timed out after ${timeoutMs} ms`);
    }
    throw error;
  }
}

export async function completeAgent(prompt, { maxOutputTokens = 1024, idempotencyKey, timeoutMs = 60_000, reasoningEffort = null, onDelta = null } = {}) {
  if (typeof prompt !== 'string' || prompt.trim() === '') {
    throw new Error('prompt is required');
  }
  const identity = await loadAgentConfig();
  if (!process.env[identity.bridge_token_env]) {
    throw new Error('Analyst bridge credential missing');
  }
  const config = await verifiedBridge(identity);
  const callId = idempotencyKey || deriveIdempotencyKey('adhoc', prompt, config.model);
  const options = { callId, maxOutputTokens, timeoutMs, reasoningEffort, onDelta };

  let frames = await post(prompt, config, options);
  let terminal = terminalResponse(frames);
  let recovered = false;

  // A stream can end before the terminal event. The contract forbids re-execution:
  // recover the settled material for the same call id instead of issuing a new inference.
  if (!terminal) {
    const recovery = await post(prompt, config, { ...options, timeoutMs: 45_000, recoverOnly: true, onDelta: null }).catch(() => null);
    const recoveredTerminal = terminalResponse(recovery ?? []);
    if (recoveredTerminal) {
      frames = recovery;
      terminal = recoveredTerminal;
      recovered = true;
    }
  }

  if (!terminal) {
    throw new Error('LLMRouter bridge returned no terminal response event');
  }
  const payload = terminal.response ?? {};
  if (terminal.type !== 'response.completed') {
    throw new Error(`LLMRouter response ${terminal.type}: ${payload.status ?? 'unknown'}`);
  }
  return {
    id: payload.id,
    callId,
    recovered,
    status: payload.status,
    text: responseText(payload),
    usage: payload.usage ?? null,
    route: config.route,
    principal: config.principal,
    model: config.model,
  };
}
