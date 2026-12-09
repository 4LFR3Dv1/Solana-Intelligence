import { snapshot, evidence, configured, globalContext, assetDetail, events, aboutFor } from './coingecko.mjs';
import { completeAgent } from './agent.mjs';
import { investigate } from './agent/investigate.mjs';
import { chat } from './agent/chat.mjs';
import { runsFor } from './journal.mjs';
import { startAutonomy, getAutonomyState, scanAutonomy, noteUserActivity } from './agent/autonomy.mjs';
import { startTelegram, telegramStatus } from './telegram.mjs';

void startTelegram();
startAutonomy();

const iconCache = new Map();

async function iconEntry(url) {
  let entry = iconCache.get(url);
  if (!entry) {
    const upstream = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!upstream.ok) throw new Error('icon_unavailable');
    entry = { type: upstream.headers.get('content-type') || 'image/png', body: Buffer.from(await upstream.arrayBuffer()) };
    iconCache.set(url, entry);
  }
  return entry;
}

const json = (res, status, body) => {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(payload);
};

const readBody = async (req, limit = 16 * 1024) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('body_too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
};

export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/autonomy') {
    return json(res, 200, await getAutonomyState());
  }

  if (url.pathname === '/api/autonomy/scan') {
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    if (process.env.SI_AUTONOMY_ALLOW_SCAN !== '1') return json(res, 403, { error: 'scan_disabled' });
    return json(res, 200, await scanAutonomy({ force: true }));
  }

  if (url.pathname === '/api/telegram') {
    return json(res, 200, await startTelegram());
  }

  if (url.pathname === '/api/analyst/chat') {
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    try {
      const raw = await readBody(req);
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return json(res, 400, { error: 'invalid_json' });
      }
      const message = typeof payload?.message === 'string' ? payload.message.trim().slice(0, 400) : '';
      if (!message) return json(res, 400, { error: 'message_required' });
      const symbol = typeof payload?.symbol === 'string' && /^[A-Za-z0-9]{2,12}$/.test(payload.symbol) ? payload.symbol.toUpperCase() : null;
      noteUserActivity();
      const stream = String(req.headers.accept ?? '').includes('text/event-stream') || payload?.stream === true;

      if (stream) {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        res.flushHeaders?.();
        const send = (type, value) => {
          if (res.writableEnded) return;
          res.write(`data: ${JSON.stringify({ type, ...value })}\n\n`);
        };
        try {
          const snap = await snapshot();
          const result = await chat({
            message,
            symbol,
            assets: snap.assets,
            onStage: stage => send('stage', stage),
          });
          send('result', { result });
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          send('error', { error: detail.slice(0, 300), code: error?.code ?? null });
        }
        res.end();
        return;
      }

      const snap = await snapshot();
      const result = await chat({ message, symbol, assets: snap.assets });
      return json(res, 200, result);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (text === 'body_too_large') return json(res, 413, { error: 'body_too_large' });
      if (error?.code === 'unknown_asset') return json(res, 404, { error: 'unknown_asset' });
      return json(res, 502, { error: 'chat_failed', detail: text.slice(0, 300) });
    }
  }

  if (url.pathname === '/api/analyst/investigate') {
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    try {
      const raw = await readBody(req);
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return json(res, 400, { error: 'invalid_json' });
      }
      const symbol = typeof payload?.symbol === 'string' ? payload.symbol.trim().toUpperCase() : '';
      if (!/^[A-Z0-9]{2,12}$/.test(symbol)) return json(res, 400, { error: 'symbol_required' });
      noteUserActivity();
      const result = await investigate(symbol);
      return json(res, 200, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'body_too_large') return json(res, 413, { error: 'body_too_large' });
      if (error?.code === 'unknown_asset') return json(res, 404, { error: 'unknown_asset' });
      return json(res, 502, { error: 'investigation_failed', detail: message.slice(0, 300) });
    }
  }

  if (url.pathname === '/api/agent') {
    if (process.env.SI_AGENT_DEV !== '1') return json(res, 410, { error: 'dev_endpoint_disabled' });
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    try {
      const raw = await readBody(req);
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return json(res, 400, { error: 'invalid_json' });
      }
      const prompt = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
      if (!prompt) return json(res, 400, { error: 'prompt_required' });
      const maxOutputTokens = Number.isInteger(payload?.max_output_tokens) ? payload.max_output_tokens : 1024;
      const result = await completeAgent(prompt, { maxOutputTokens });
      return json(res, 200, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'body_too_large') return json(res, 413, { error: 'body_too_large' });
      return json(res, 502, { error: 'agent_failure', detail: message.slice(0, 300) });
    }
  }

  if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' });

  try {
    if (url.pathname === '/api/health') {
      const config = configured();
      return json(res, 200, { ok: config.key, source: 'coingecko', baseUrl: config.baseUrl, category: config.category, universe: config.universe, deep: config.deep });
    }


    if (url.pathname === '/api/icons') {
      const snap = await snapshot();
      const wanted = (url.searchParams.get('symbols') || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      const list = wanted.length ? snap.assets.filter(asset => wanted.includes(asset.symbol)) : snap.assets;
      const out = {};
      await Promise.all(list.map(async asset => {
        if (!asset.image) return;
        try {
          const entry = await iconEntry(asset.image);
          out[asset.symbol] = `data:${entry.type};base64,${entry.body.toString('base64')}`;
        } catch { /* skip missing icon */ }
      }));
      res.setHeader('cache-control', 'public, max-age=3600');
      return json(res, 200, out);
    }

    if (url.pathname.startsWith('/api/icon/')) {
      const symbol = decodeURIComponent(url.pathname.slice('/api/icon/'.length)).toUpperCase();
      const snap = await snapshot();
      const asset = snap.assets.find(a => a.symbol === symbol);
      if (!asset?.image) return json(res, 404, { error: 'no_icon' });
      let entry;
      try { entry = await iconEntry(asset.image); }
      catch { return json(res, 404, { error: 'icon_unavailable' }); }
      res.statusCode = 200;
      res.setHeader('content-type', entry.type);
      res.setHeader('cache-control', 'public, max-age=86400');
      return res.end(entry.body);
    }
    if (url.pathname === '/api/market') {
      const data = await snapshot();
      return json(res, 200, data);
    }

    if (url.pathname === '/api/global') {
      const data = await globalContext();
      return json(res, 200, data);
    }

    if (url.pathname === '/api/events') {
      const data = await events();
      return json(res, 200, data);
    }

    const aboutMatch = url.pathname.match(/^\/api\/about\/([A-Z0-9]{2,12})$/i);
    if (aboutMatch) {
      const data = await aboutFor(aboutMatch[1].toUpperCase());
      if (!data) return json(res, 404, { error: 'unknown_asset' });
      return json(res, 200, data);
    }
    const runsMatch = url.pathname.match(/^\/api\/runs\/([A-Z0-9]{2,12})$/i);
    if (runsMatch) {
      const data = await runsFor(runsMatch[1].toUpperCase());
      return json(res, 200, { symbol: runsMatch[1].toUpperCase(), runs: data });
    }
    const assetMatch = url.pathname.match(/^\/api\/asset\/([A-Z0-9]{2,12})$/i);
    if (assetMatch) {
      const data = await assetDetail(assetMatch[1].toUpperCase());
      if (!data) return json(res, 404, { error: 'unknown_asset' });
      return json(res, 200, data);
    }

    const match = url.pathname.match(/^\/api\/market\/([A-Z0-9]{2,12})$/i);
    if (match) {
      const data = await evidence(match[1].toUpperCase());
      if (!data) return json(res, 404, { error: 'unknown_asset' });
      return json(res, 200, data);
    }

    return json(res, 404, { error: 'not_found' });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = /not configured/i.test(message) ? 503 : 502;
    return json(res, status, { error: 'upstream_failure', detail: message.slice(0, 300) });
  }
}
