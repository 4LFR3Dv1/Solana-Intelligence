// Build a standalone deployment without uploading the working tree.
import { build } from 'vite';
import { copyFile, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const stage = await mkdtemp(join(tmpdir(), 'si-railway-'));
process.env.VITE_SITE_ORIGIN = 'https://solanaintelligence.pro';
process.env.VITE_TERMINAL_ORIGIN = 'https://app.solanaintelligence.pro';
await build({ logLevel: 'error', build: { outDir: join(stage, 'dist'), sourcemap: false } });
const files = [
  'package.json',
  'package-lock.json',
  'src/preferences.js',
  'src/examples.js',
  'src/symbols.js',
  'src/market-intent.js',
  'src/flow/series.js',
  '.si/agent.json',
];
for (const f of await readdir('server', { recursive: true })) {
  if (f.endsWith('.mjs')) files.push(join('server', f));
}
for (const file of files) {
  const target = join(stage, file);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(file, target);
}
const secrets = [
  'SI_COMMUNITY_TOKEN',
  'SI_COMMUNITY_CHAT',
  'COINGECKO_API_KEY',
  'SI_AGENT_BRIDGE_TOKEN',
  'SI_JUPITER_API_KEY',
  'SI_X402_FACILITATOR_TOKEN',
]
  .map((k) => process.env[k])
  .filter((v) => v && v.length >= 8);
for (const file of await readdir(stage, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const bytes = await readFile(join(file.parentPath, file.name));
  if (file.name.startsWith('.env') || secrets.some((s) => bytes.includes(s)))
    throw Error('Unexpected private file in deployment');
}
await writeFile(
  join(stage, 'Dockerfile'),
  [
    'FROM node:24-bookworm-slim',
    'RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core',
    'WORKDIR /app',
    'COPY package*.json ./',
    'RUN npm ci --omit=dev --no-fund --no-audit',
    'COPY server ./server',
    'COPY src ./src',
    'COPY .si/agent.json ./.si/agent.json',
    'COPY dist ./dist',
    'ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080',
    'EXPOSE 8080',
    'CMD ["node", "server/index.mjs"]',
    '',
  ].join('\n'),
);
await writeFile(
  join(stage, 'railway.json'),
  JSON.stringify(
    {
      build: { builder: 'DOCKERFILE' },
      deploy: {
        healthcheckPath: '/api/health',
        healthcheckTimeout: 100,
        restartPolicyType: 'ON_FAILURE',
        restartPolicyMaxRetries: 5,
      },
    },
    null,
    2,
  ),
);
console.log(stage);
