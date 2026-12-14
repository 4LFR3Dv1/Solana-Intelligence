import { marketplace } from './economy/pages.mjs';
import { analystResponse } from './analyst-response.mjs';
import { presenceApi } from './presence-api.mjs';
import {
  snapshot,
  markets,
  liquidityOf,
  evidence,
  configured,
  globalContext,
  assetDetail,
  events,
  aboutFor,
} from './coingecko.mjs';
import { completeAgent } from './agent.mjs';
import { investigate } from './agent/investigate.mjs';
import { chat } from './agent/chat.mjs';
import { runsFor } from './journal.mjs';
import { startAutonomy, getAutonomyState, scanAutonomy, noteUserActivity } from './agent/autonomy.mjs';
import { startTelegram, telegramStatus } from './telegram.mjs';
import { startCommunity, communityStatus } from './community.mjs';

const presence = presenceApi({ snapshot, liquidityOf });
const economy = presence.economy;
export const serveMarket = marketplace(presence.space,economy.market);
if (configured().key && process.env.SI_MONITOR !== '0') {
  setInterval(() => presence.scan(markets).catch(() => {}), 120000).unref();
}
void startTelegram();
startCommunity(markets);
startAutonomy();

const iconCache = new Map();

async function iconEntry(url, signal = AbortSignal.timeout(10000)) {
  let entry = iconCache.get(url);
  if (!entry) {
    const upstream = await fetch(url, { signal });
    if (!upstream.ok) throw new Error('icon_unavailable');
    entry = {
      type: upstream.headers.get('content-type') || 'image/png',
      body: Buffer.from(await upstream.arrayBuffer()),
    };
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
  if (req.method === 'GET' && url.pathname === '/api/community') {
    return json(res, 200, communityStatus());
  }

  if (req.method === 'POST') {
    const origin = req.headers.origin;
    if (
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (origin && !['http://' + req.headers.host, 'https://' + req.headers.host].includes(origin))
    )
      return json(res, 403, { error: 'foreign_origin' });
  }
  if (url.pathname.startsWith('/api/x402/v1/')) return economy.handle(req, res, url, json, readBody);
  if (url.pathname === '/api/space') return presence.handle(req, res, url, json, readBody);
  const owner = presence.owner(req);
  const prefs = owner && presence.space.account(owner).prefs;
  if (url.pathname.startsWith('/api/analyst/')) {
    if (!prefs?.investigate || req.headers['x-si-owner'] !== owner)
      return json(res, 403, { error: 'Enable investigations in your workspace' });
    try {
      presence.throttle('analyst:' + owner, 10);
    } catch {
      return json(res, 429, { error: 'Rate limited' });
    }
  }
  if (url.pathname === '/api/autonomy') {
    if (!prefs?.monitor || !prefs.investigate)
      return json(res, 200, { enabled: false, phase: 'idle', memory: [] });
    const data = await getAutonomyState();
    if (prefs.assets.length) {
      const allowed = new Set(
        (await markets().catch(() => [])).filter((a) => prefs.assets.includes(a.id)).map((a) => a.symbol),
      );
      for (const field of ['mission', 'lastMission'])
        if (!allowed.has(data[field]?.symbol)) data[field] = null;
      data.phase = data.mission?.phase ?? 'idle';
      data.memory = data.memory.filter((m) => allowed.has(m.symbol));
    }
    return json(res, 200, data);
  }

  if (url.pathname === '/api/autonomy/scan') {
    if (!prefs?.investigate || !prefs.monitor || req.headers['x-si-owner'] !== owner)
      return json(res, 403, { error: 'scan_disabled' });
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
      const symbol =
        typeof payload?.symbol === 'string' && /^[A-Za-z0-9]{2,12}$/.test(payload.symbol)
          ? payload.symbol.toUpperCase()
          : null;
      noteUserActivity();
      const history = presence.space
        .many(
          "SELECT kind,at,data FROM items WHERE owner=? AND kind IN ('investigation','move') ORDER BY seq DESC LIMIT 4",
          owner,
        )
        .map((r) => ({
          type: r.kind,
          symbol: JSON.parse(r.data).symbol,
          investigatedAt: new Date(r.at).toISOString(),
          status: 'recorded',
        }));
      const stream =
        String(req.headers.accept ?? '').includes('text/event-stream') || payload?.stream === true;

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
            owner,
            history,
            voice: prefs.voice,
            onStage: ({ stage }) => { if (stage === 'observation') send('stage', { stage }); },
          });
          presence.record(owner, result);
          send('result', { result: analystResponse(result) });
        } catch (error) {
          send('error', { error: 'Market analysis is temporarily unavailable.' });
        }
        res.end();
        return;
      }

      const snap = await snapshot();
      const result = await chat({ message, symbol, assets: snap.assets, owner, history, voice: prefs.voice });
      presence.record(owner, result);
      return json(res, 200, analystResponse(result));
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (text === 'body_too_large') return json(res, 413, { error: 'body_too_large' });
      if (error?.code === 'unknown_asset') return json(res, 404, { error: 'unknown_asset' });
      return json(res, 502, { error: 'chat_failed' });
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
      const result = await investigate(symbol, { owner });
      delete result.file;
      presence.record(owner, result);
      return json(res, 200, analystResponse(result));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'body_too_large') return json(res, 413, { error: 'body_too_large' });
      if (error?.code === 'unknown_asset') return json(res, 404, { error: 'unknown_asset' });
      return json(res, 502, { error: 'investigation_failed' });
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
      return json(res, 502, { error: 'agent_failure' });
    }
  }

  if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' });

  try {
    if (url.pathname === '/api/health') {
      const config = configured();
      return json(res, 200, {
        ok: config.key,
        source: 'coingecko',
        baseUrl: config.baseUrl,
        category: config.category,
        universe: config.universe,
        deep: config.deep,
      });
    }

    if (url.pathname === '/api/icons') {
      const snap = await snapshot();
      const wanted = (url.searchParams.get('symbols') || '')
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const list = wanted.length ? snap.assets.filter((asset) => wanted.includes(asset.symbol)) : snap.assets;
      const out = {};
      // Bound concurrent image downloads on a cold start. A missing icon falls back to initials.
      const deadline = AbortSignal.timeout(10000);
      const download = async (asset) => {
        const entry = await iconEntry(asset.image, deadline);
        out[asset.symbol] = `data:${entry.type};base64,${entry.body.toString('base64')}`;
      };
      const images = list.filter((asset) => asset.image).values();
      const missed = [];
      const worker = async () => {
        for (const asset of images) {
          if (deadline.aborted) return;
          try {
            await download(asset);
          } catch {
            missed.push(asset);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(10, list.length) }, worker));
      // Retry isolated failures once within the same time budget.
      if (missed.length <= 10 && !deadline.aborted) await Promise.allSettled(missed.map(download));
      res.setHeader('cache-control', 'public, max-age=3600');
      return json(res, 200, out);
    }

    if (url.pathname.startsWith('/api/icon/')) {
      const symbol = decodeURIComponent(url.pathname.slice('/api/icon/'.length)).toUpperCase();
      const snap = await snapshot();
      const asset = snap.assets.find((a) => a.symbol === symbol);
      if (!asset?.image) return json(res, 404, { error: 'no_icon' });
      let entry;
      try {
        entry = await iconEntry(asset.image);
      } catch {
        return json(res, 404, { error: 'icon_unavailable' });
      }
      res.statusCode = 200;
      res.setHeader('content-type', entry.type);
      res.setHeader('cache-control', 'public, max-age=86400');
      return res.end(entry.body);
    }
    if (url.pathname === '/api/market') {
      const data = await snapshot();
      if (url.searchParams.has('preview')) {
        const ids = url.searchParams.get('preview').split(',').slice(0, 5);
        const valid = data.assets.filter((a) => a.price > 0 && Number.isFinite(a.change24h));
        const preferred = ids.map((id) => valid.find((a) => a.id === id)).filter(Boolean);
        const assets = [...new Set([...preferred, ...valid])]
          .slice(0, 5)
          .map(({ id, symbol, name, price, change24h, volume24h, rvol, sparkline }) => ({
            id,
            symbol,
            name,
            price,
            change24h,
            volume24h,
            rvol,
            sparkline,
          }));
        return json(res, 200, { fetchedAt: data.fetchedAt, assets });
      }
      if (owner && prefs.monitor) presence.space.observe(data.assets, Date.now(), owner);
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
      if (!owner) return json(res, 401, { error: 'Sign in to continue' });
      const data = (await runsFor(runsMatch[1].toUpperCase(), owner))
        .map(({kind,status,startedAt,completedAt}) => ({kind,status,startedAt,completedAt}));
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
    return json(res, status, { error: 'upstream_failure' });
  }
}
