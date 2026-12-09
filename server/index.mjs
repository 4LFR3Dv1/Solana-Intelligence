import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { handleApi } from './api.mjs';

const root = join(process.cwd(), 'dist');
const port = Number(process.env.PORT || 4173);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  if (req.url?.startsWith('/api/')) return handleApi(req, res);

  const path = normalize(decodeURIComponent((req.url || '/').split('?')[0]));
  const file = join(root, path === '/' ? 'index.html' : path);
  if (!file.startsWith(root)) {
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

server.listen(port, '127.0.0.1', () => {
  console.log(`Solana Intelligence on http://127.0.0.1:${port}`);
});
