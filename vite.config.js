import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

function coingeckoApi() {
  const mount = server => {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith('/api/')) {
        if (/^\/(marketplace|agents|services|categories|research|social|economy|robots\.txt|sitemap.*\.xml)(?:[/?]|$)/.test(req.url)) {
          const {serveMarket}=await import('./server/api.mjs');
          if(await serveMarket(req,res))return;
        }
        return next();
      }
      const { handleApi } = await import('./server/api.mjs');
      try {
        await handleApi(req, res);
      } catch (error) {
        res.statusCode = 502;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: 'upstream_failure', detail: String(error).slice(0, 200) }));
      }
    });
  };
  return { name: 'coingecko-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig(({ mode }) => {
  // Non-VITE variables stay in the Node process and are never exposed to the bundle.
  for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ''))) {
    if (!key.startsWith('VITE_') && process.env[key] === undefined) process.env[key] = value;
  }

  return {
    plugins: [vue(), coingeckoApi()],
    server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.si/**'] } },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  };
});
