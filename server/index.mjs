import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';
import { handleApi, serveMarket } from './api.mjs';

const root = join(process.cwd(), 'dist');
const port = Number(process.env.PORT || 4173);

const types = {
  '.mp4': 'video/mp4',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const site = process.env.VITE_SITE_ORIGIN && new URL(process.env.VITE_SITE_ORIGIN);
const terminal = process.env.VITE_TERMINAL_ORIGIN && new URL(process.env.VITE_TERMINAL_ORIGIN);
const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (process.env.RAILWAY_ENVIRONMENT_ID) res.setHeader('X-Frame-Options', 'DENY');
  if (/^\/(?:brand\/mark\.svg|favicon\.ico)(?:\?|$)/.test(req.url)) {
    res.writeHead(302, { location: '/brand/xenos-112.webp' });
    return res.end();
  }
  try { if(await serveMarket(req,res))return; }
  catch { res.writeHead(503,{'Cache-Control':'no-store'}); return res.end('Marketplace unavailable'); }
  if (req.url?.startsWith('/api/')) {
    try {
      await handleApi(req, res);
    } catch {
      if (res.headersSent) return res.end();
      res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'request_failed' }));
    }
    return;
  }
  if (site && terminal && site.host !== terminal.host && req.headers.host === site.host &&
      /^\/(?:app(?:[/?]|$)|@)/.test(req.url) && ['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(307, { location: terminal.origin + req.url });
    return res.end();
  }

  let path;
  try { path=normalize(decodeURIComponent((req.url || '/').split('?')[0])); }
  catch { res.statusCode=400; return res.end(); }
  const file = join(root, path === '/' ? 'index.html' : path);
  if (!file.startsWith(root + sep)) {
    res.statusCode = 403;
    return res.end('forbidden');
  }

  try {
    const info = await stat(file);
    if (info.isDirectory()) throw new Error('directory');
    const body = await readFile(file);
    res.statusCode = 200;
    res.setHeader('content-type', types[extname(file)] || 'application/octet-stream');
    res.setHeader('cache-control', extname(file) === '.html' ? 'no-store' : 'public, max-age=300');
    return res.end(body);
  } catch {
    const body = await readFile(join(root, 'index.html')).catch(() => null);
    if (!body) {
      res.statusCode = 404;
      return res.end('build the app first: npm run build');
    }
    res.statusCode = 200;
    res.setHeader('content-type', types['.html']);
    res.setHeader('cache-control', 'no-store');
    return res.end(body);
  }
});

const host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => {
  console.log(`Solana Intelligence on http://${host}:${server.address().port}`);
});
