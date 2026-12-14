# Railway deployment

The project `solana-intelligence` runs one `web` service in the production environment. Both domains use port 8080. [solanaintelligence.pro](https://solanaintelligence.pro/) serves the landing page, developer catalog and Explorer. [app.solanaintelligence.pro](https://app.solanaintelligence.pro/) opens the terminal. Visiting `/app` or a shared profile on the landing domain redirects to the terminal so the session stays on one host.

## Release from a local checkout

Use Node 24 and the Railway CLI. The CLI must be linked to the intended project, production environment and web service. Confirm the selection with `railway status` before uploading. The following PowerShell commands create a fresh staging directory and deploy its contents.

```powershell
npm ci
npm test
npm run check:sdk
npx playwright install chromium
npm run test:space
railway status
$stage = node --env-file=.env.local scripts/railway-stage.mjs
if ($LASTEXITCODE -ne 0 -or !$stage) { throw "Build failed" }
railway up $stage --path-as-root --service web --environment production --detach
railway service status
```

The staging script builds the public web bundle with both origins, copies the server modules, shared JavaScript dependencies, lockfile and agent configuration, then writes the container and health check configuration. It excludes the local database, environment files, recordings and Git history. The service uses direct CLI uploads. A local commit or a change to the GitHub repository alone does not update production.

## Runtime

- Attach the persistent volume at `/data`. Use one replica with `SI_SPACE_DB=/data/workspaces.sqlite` and `SI_RUNS_PATH=/data/runs`. A volume is not a backup. Take a snapshot before a schema migration and plan for an interruption when the volume changes containers.
- Set `HOST=0.0.0.0`, `PORT=8080`, `NODE_ENV=production`, `VITE_SITE_ORIGIN=https://solanaintelligence.pro` and `VITE_TERMINAL_ORIGIN=https://app.solanaintelligence.pro` on the service. The origins must match the build.
- Provide `COINGECKO_API_KEY` only as a Railway server variable. Keep `SI_MONITOR=1` for workspace monitoring. Leave the local model bridge and Telegram credentials unset. The hosted analyst can present evidence from CoinGecko without a model.
- Keep `SI_X402_NETWORK=off`, `SI_DATA_PURCHASES=0`, `SI_JUPITER_EXECUTION=0`, `SI_AGENT_DEV=0`, `SI_AUTONOMY=0` and `SI_AUTONOMY_ALLOW_SCAN=0`. The public version supports unsigned previews and paper trades.
- Porkbun uses an ALIAS for the apex, a CNAME for `app` and the two Railway verification TXT records. Consult `railway domain status` for each hostname when changing DNS. The wildcard parking record is independent.

After deployment, check both HTTPS certificates, the launch link, the Xenos favicon, the health response and a fresh CoinGecko snapshot. Run a private investigation and request a Jupiter quote. Do not submit a wallet transaction during this check.
