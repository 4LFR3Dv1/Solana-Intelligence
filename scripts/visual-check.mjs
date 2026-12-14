import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const evidence = {
  revision: process.env.GITHUB_SHA ?? 'local',
  source: 'coingecko-pro-api',
  checks: [],
  errors: [],
  externalRequests: [],
  api: {},
};
const record = (name, detail = {}) => evidence.checks.push({ name, ...detail });
const port=process.env.SI_VISUAL_PORT || '4173';
const origin = 'http://127.0.0.1:'+port;
const offlineAllowed = process.env.SI_VISUAL_OFFLINE === '1';

await mkdir('evidence/personal', { recursive: true });
const dist = await stat('dist/index.html').catch(() => null);
if (!dist) throw Error('dist/index.html missing — run npm run build first');

const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', port, '--strictPort'],
  { stdio: 'inherit', env: { ...process.env, SI_AUTONOMY: '0', SI_SPACE_DB: ':memory:', SI_MONITOR:'0', SI_TELEGRAM_BOT_TOKEN:'' } },
);
let browser;

async function instrument(page, bucket) {
  page.on('pageerror', error => evidence.errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin && url.pathname.startsWith('/api/')) bucket.push(url.pathname);
  });
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (url.startsWith(`${origin}/`) || url.startsWith('data:') || url.startsWith('blob:')) {
      return route.continue();
    }
    evidence.externalRequests.push(url);
    await route.abort();
  });
}

try {
  let health = null;
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`${origin}/api/health`);
      if (response.ok) {
        health = await response.json();
        break;
      }
    } catch {}
    if (i === 59) throw Error('preview unavailable');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  evidence.health = health;
  const live = health?.ok === true;
  if (!live && !offlineAllowed) {
    throw Error(`CoinGecko is not configured: ${JSON.stringify(health)}`);
  }
  if (!live) record('live market skipped', { reason: 'SI_VISUAL_OFFLINE=1', health });

  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
  });

  const apiPaths = [];
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 });
  const signup=await page.request.post(origin+'/api/space',{headers:{'x-si':'workspace'},data:{action:'register',handle:'visualcheck',password:crypto.randomUUID(),prefs:{assets:[]}}});
  assert.equal(signup.status(),200);
  await instrument(page, apiPaths);
  await page.goto(origin + '/app', { waitUntil: 'domcontentloaded' });

  const canvas = page.locator('[data-testid="market-flow"] canvas');
  await canvas.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="market-flow"] canvas');
    return element instanceof HTMLCanvasElement && element.width >= 300 && element.height >= 300;
  }, null, { timeout: 30000 });

  const shell = await page.evaluate(() => ({
    stripMetrics: [...document.querySelectorAll('.global-strip .metrics div')].map(item => item.innerText.replace(/\s+/g, ' ').trim()),
    alerts: document.querySelector('.alerts header small')?.textContent.trim() ?? null,
    socket: !!document.querySelector('.xenos-socket'),
    identity: !!document.querySelector('[data-testid="agent-identity"]'),
    anchors: document.querySelectorAll('[data-xenos-anchor]').length,
    pulse: document.querySelector('[data-widget="volume_surge"]')?.innerText.replace(/\s+/g, ' ').trim() ?? null,
  }));
  assert.ok(shell.socket, 'the island must expose the Xenos socket');
  assert.ok(shell.pulse, 'Market Pulse should be open by default');
  assert.match(shell.pulse, /breadth/i);
  assert.match(shell.pulse, /universe/i);
  record('shell renders', { ...shell, pulse: shell.pulse.slice(0, 160) });

  const mapBox = await canvas.boundingBox();
  assert.ok(mapBox.width > 400 && mapBox.height > 300, `map too small: ${JSON.stringify(mapBox)}`);

  if (live) {
    await page.waitForFunction(() => document.querySelectorAll('.watchlist li').length >= 60, null, { timeout: 90000 });
    await page.waitForFunction(() => !document.querySelector('[data-testid="market-loading"]'), null, { timeout: 30000 });
    await page.waitForFunction(() => document.querySelectorAll('.watchlist img.icon').length >= 50, null, { timeout: 30000 });

    await page.waitForFunction(() => [...document.querySelectorAll('.watchlist img.icon')].every(i => i.complete));
    await page.waitForTimeout(150);
    await page.screenshot({path:'evidence/personal/flow.png'});
    const beforeZoom = await page.locator('.flow-windows [aria-pressed=true]').innerText();
    await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -240);
    await page.waitForTimeout(400);
    const afterZoom = await page.locator('.flow-windows [aria-pressed=true]').innerText();
    assert.notEqual(afterZoom, beforeZoom, 'wheel must change the time window');
    await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(mapBox.x + mapBox.width / 2 + 120, mapBox.y + mapBox.height / 2 + 60, { steps: 6 });
    await page.mouse.up();
    await page.getByRole('slider',{name:'Replay position'}).waitFor();
    await page.locator('.rover.traveling').waitFor();
    await page.waitForTimeout(440);
    await page.screenshot({path:'evidence/personal/replay.png'});
    await page.locator('.agent-toggle').click();
    await page.locator('.xenos-socket .xenos').waitFor();
    await page.locator('.agent-toggle').click();
    const slider = page.getByRole('slider', { name: 'Replay position' });
    await slider.press('Home');
    await slider.press('ArrowRight');
    assert.equal(Number(await slider.inputValue()), 1);
    await page.getByRole('button', { name: 'Play replay' }).click();
    await page.waitForTimeout(650);
    const playback = await page.evaluate(async () => {
      const guide = document.querySelector('.flow-guide');
      const range = document.querySelector('.flow-axis input');
      const positions = new Set(), steps = new Set();
      let error = 0, last = 0;
      const start = performance.now();
      while (performance.now() - start < 850) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const x = guide.getBoundingClientRect().left;
        if (x < last) throw new Error('Replay moved backwards');
        const agent = document.querySelector('.rover.traveling').getBoundingClientRect();
        error = Math.max(error, Math.abs(agent.x + agent.width / 2 - x));
        last = x;
        positions.add(x);
        steps.add(Math.floor(Number(range.value)));
      }
      return { positions: positions.size, samples: steps.size, error };
    });
    assert(playback.positions > playback.samples, 'Replay should move between samples');
    assert(playback.error < 2, 'Xenos should stay aligned with the replay cursor');
    await page.getByRole('button', { name: 'Pause replay' }).click();
    const paused = await slider.inputValue();
    await page.getByRole('button', { name: 'Replay speed 1×' }).click();
    await page.getByRole('button', { name: 'Replay speed 2×' }).click();
    await page.getByRole('button', { name: 'Replay speed 0.5×' }).click();
    assert.equal(await slider.inputValue(), paused);
    record('Market Flow continuous replay and agent alignment', playback);
    await page.getByRole('button',{name:'Exit replay'}).click();
    await page.getByRole('button',{name:'3D',exact:true}).click();
    record('Market Flow time zoom and drag to replay', { beforeZoom, afterZoom, mapBox });

    const market = await page.evaluate(() => ({
      rows: document.querySelectorAll('.watchlist li').length,
      context: document.querySelector('[data-testid="market-context"]')?.textContent.trim() ?? '',
      strip: [...document.querySelectorAll('.global-strip .metrics div')].map(item => item.innerText.replace(/\s+/g, ' ').trim()),
      alerts: document.querySelector('.alerts header small')?.textContent.trim() ?? '',
      anchors: document.querySelectorAll('[data-xenos-anchor]').length,
    }));
    assert.equal(market.rows, 60, `expected 60 assets, got ${market.rows}`);
    assert.ok(market.anchors >= 62, `expected Xenos anchors, got ${market.anchors}`);
    assert.match(market.context, /^Market.*60 assets$/);
    assert.equal(market.strip.length, 4);
    assert.ok(market.strip.some(item => /\$/.test(item)), 'global strip should show live USD values');
    assert.match(market.alerts, /\d+ active/);

    const iconRequests = apiPaths.filter(path => path === '/api/icons');
    const individualIcons = apiPaths.filter(path => path.startsWith('/api/icon/'));
    assert.equal(iconRequests.length, 1, `expected one batched icon call, got ${iconRequests.length}`);
    assert.equal(individualIcons.length, 0, `expected no per-symbol icon calls, got ${individualIcons.length}`);
    record('live snapshot and batched icons', { ...market, iconRequests: iconRequests.length, individualIcons: individualIcons.length });

    await page.screenshot({ path: 'evidence/personal/desktop.png', fullPage: true });

    // Focus must come from the in-memory snapshot; only about + runs are fetched.
    const focusCursor = apiPaths.length;
    const target = await page.evaluate(() => {
      const row = [...document.querySelectorAll('.watchlist li')]
        .find(item => item.querySelector('.sym')?.textContent.trim() !== 'SOL');
      row?.click();
      return row?.querySelector('.sym')?.textContent.trim() ?? null;
    });
    assert.ok(target, 'expected a second asset to focus');
    await page.waitForFunction(
      symbol => document.querySelector('.dossier .asset-meta span')?.textContent.trim().startsWith(symbol),
      target,
      { timeout: 10000 },
    );
    await page.waitForTimeout(900);
    const focusRequests = apiPaths.slice(focusCursor).sort();
    assert.deepEqual(focusRequests, [`/api/about/${target}`, `/api/runs/${target}`]);
    record('focus is snapshot-first', { symbol: target, requests: focusRequests });

    await page.waitForSelector('.dossier .pane > .grid');
    const marketTab = await page.evaluate(() => {
      const pane = document.querySelector('.dossier .pane');
      return {
        metrics: document.querySelectorAll('.dossier .pane > .grid > div').length,
        visualisations: document.querySelectorAll('.dossier .pane .viz-card').length,
        ribbon: !!document.querySelector('.dossier .pane .ribbon'),
        about: !!document.querySelector('.about-block'),
        aboutHeadings: [...document.querySelectorAll('.about-block h3')].map(h => h.textContent.trim()),
        pane: pane ? { client: pane.clientHeight, scroll: pane.scrollHeight } : null,
      };
    });
    assert.equal(marketTab.metrics, 12, `expected 12 market metrics, got ${marketTab.metrics}`);
    assert.ok(marketTab.visualisations >= 3, `expected market visualisations, got ${marketTab.visualisations}`);
    assert.ok(marketTab.ribbon, 'expected the 7d position ribbon');
    assert.deepEqual(marketTab.aboutHeadings, ['About', 'Know more']);
    assert.ok(marketTab.pane.scroll >= marketTab.pane.client - 2, 'market pane should be filled by its content');
    record('market tab', marketTab);
    await page.screenshot({ path: 'evidence/personal/dossier-market.png', fullPage: true });

    const chartCursor = apiPaths.length;
    await page.getByRole('button', { name: 'Chart', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.dossier .candles g').length > 0, null, { timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll('.dossier .vp-row').length > 0, null, { timeout: 20000 });
    const chart = await page.evaluate(() => ({
      candles: document.querySelectorAll('.dossier .candles g').length,
      height: document.querySelector('.dossier svg.chart')?.getBoundingClientRect().height ?? 0,
      stats: document.querySelectorAll('.dossier .chart-stats > div').length,
      rsi: !!document.querySelector('.rsi-line'),
      drawdown: !!document.querySelector('.dd-line'),
      profile: document.querySelectorAll('.dossier .vp-row').length,
      profileCurrent: document.querySelectorAll('.dossier .vp-track i.current').length,
    }));
    assert.ok(chart.candles >= 30, `expected candles, got ${chart.candles}`);
    assert.ok(chart.height > 100, `chart collapsed to ${chart.height}px`);
    assert.equal(chart.stats, 4);
    assert.ok(chart.rsi && chart.drawdown, 'expected RSI and drawdown series');
    assert.ok(chart.profile >= 8, `expected volume profile bins, got ${chart.profile}`);
    assert.equal(chart.profileCurrent, 1, 'exactly one profile bin should mark the current price');
    assert.deepEqual(apiPaths.slice(chartCursor).sort(), [`/api/asset/${target}`]);
    record('chart tab', chart);
    await page.screenshot({ path: 'evidence/personal/dossier-chart.png', fullPage: true });

    await page.getByRole('button', { name: 'Pools', exact: true }).click();
    await page.waitForSelector('.dossier .pools li');
    const pools = await page.evaluate(() => ({
      rows: document.querySelectorAll('.dossier .pools li').length,
      legend: document.querySelectorAll('.dossier .legend-list li').length,
      donut: !!document.querySelector('.dossier .donut'),
    }));
    assert.equal(pools.rows, 10, `expected 10 pools, got ${pools.rows}`);
    assert.ok(pools.legend >= 2, `expected DEX concentration legend, got ${pools.legend}`);
    assert.ok(pools.donut, 'expected the DEX concentration donut');
    record('pools tab', pools);
    await page.screenshot({ path: 'evidence/personal/dossier-pools.png', fullPage: true });

    await page.getByRole('button', { name: 'Markets', exact: true }).click();
    await page.waitForSelector('.dossier .tickers li');
    const markets = await page.evaluate(() => ({
      rows: document.querySelectorAll('.dossier .tickers li').length,
      trustSegments: document.querySelectorAll('.dossier .trust-bar i').length,
      trustLegend: document.querySelector('.dossier .trust-legend')?.innerText.replace(/\n/g, ' ') ?? '',
      spread: !!document.querySelector('.dossier .ribbon-track.small'),
    }));
    assert.equal(markets.rows, 10, `expected 10 venues, got ${markets.rows}`);
    assert.equal(markets.trustSegments, 3, 'expected green, amber and red spread buckets');
    assert.match(markets.trustLegend, /GREEN/);
    assert.ok(markets.spread, 'expected the price spread ribbon');
    record('markets tab', markets);
    await page.screenshot({ path: 'evidence/personal/dossier-markets.png', fullPage: true });

    // Return to SOL (from Market, so no detail refetch) so Evidence can show the recorded run.
    await page.getByRole('button', { name: 'Market', exact: true }).click();
    await page.evaluate(() => {
      const row = [...document.querySelectorAll('.watchlist li')]
        .find(item => item.querySelector('.sym')?.textContent.trim() === 'SOL');
      row?.click();
    });
    await page.waitForFunction(
      () => document.querySelector('.dossier .asset-meta span')?.textContent.trim().startsWith('SOL'),
      null,
      { timeout: 10000 },
    );
    await page.waitForTimeout(600);

    await page.getByRole('button', { name: 'Evidence', exact: true }).click();
    await page.waitForTimeout(600);
    const evidenceTab = await page.evaluate(() => ({
      runs: document.querySelectorAll('.dossier .runs li').length,
      journal: !!document.querySelector('.dossier .runs'),
      empty: document.querySelector('.dossier .empty-title')?.textContent.trim() ?? null,
      recognition: /Recognition/.test(document.querySelector('.dossier')?.innerText ?? ''),
    }));
    assert.ok(evidenceTab.runs > 0 ? evidenceTab.journal : evidenceTab.empty, 'expected journal runs or an explicit empty state');
    assert.ok(evidenceTab.journal || evidenceTab.recognition || evidenceTab.empty, 'evidence pane must not be blank');
    record('evidence tab', evidenceTab);
    await page.screenshot({ path: 'evidence/personal/dossier-evidence.png', fullPage: true });

    // No detail refetch when revisiting tabs already loaded.
    const assetCalls = apiPaths.filter(path => path.startsWith('/api/asset/'));
    assert.equal(assetCalls.length, 1, `expected one lazy detail call, got ${assetCalls.length}`);

    const scroll = await page.evaluate(() => {
      const list = document.querySelector('.watchlist ol');
      const start = list.scrollTop;
      list.scrollTop = 240;
      return { scrollable: list.scrollHeight > list.clientHeight, start, end: list.scrollTop };
    });
    assert.ok(scroll.scrollable, 'watchlist must scroll with 60 assets');
    assert.ok(scroll.end > scroll.start, 'watchlist scrollTop must move');
    record('watchlist scroll', scroll);
  }

  const island = page.locator('[data-testid="living-island"]');
  const toggle = island.locator('.agent-toggle');
  await island.hover();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.press('Enter');
  await island.locator('.xenos-socket .xenos').waitFor();
  const input = island.locator('.island-input');
  await input.waitFor();
  if (live) {
    await island.getByText('Explain SOL', {exact:true}).click();
    assert.match(await input.inputValue(), /SOL/);
    assert.match(await island.locator('.intro').innerText(), /CoinGecko/);
    await page.screenshot({ path:'evidence/personal/chat.png' });
  }
  await input.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  record('keyboard and contextual chat', {live});

  if (live) {
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const mobilePaths = [];
    await mobile.context().addCookies(await page.context().cookies());
    await instrument(mobile, mobilePaths);
    await mobile.goto(origin + '/app', { waitUntil: 'domcontentloaded' });
    await mobile.locator('[data-testid="market-flow"] canvas').waitFor({ timeout: 30000 });
    await mobile.waitForTimeout(1500);
    const mobileLayout = await mobile.evaluate(() => ({
      body: document.documentElement.scrollWidth,
      viewport: innerWidth,
      watchlist: getComputedStyle(document.querySelector('.watchlist')).display,
      alerts: getComputedStyle(document.querySelector('.alerts')).display,
      dossier: getComputedStyle(document.querySelector('.dossier')).display,
      island: !!document.querySelector('[data-testid="living-island"]'),
    }));
    assert.ok(mobileLayout.body <= mobileLayout.viewport + 1, `mobile overflow: ${JSON.stringify(mobileLayout)}`);
    assert.equal(mobileLayout.watchlist, 'none', 'watchlist must not overlap the field on mobile');
    assert.equal(mobileLayout.alerts, 'none');
    assert.equal(mobileLayout.dossier, 'none');
    assert.ok(mobileLayout.island, 'island must remain visible on mobile');
    record('mobile layout', mobileLayout);
    await mobile.screenshot({ path: 'evidence/personal/mobile.png', fullPage: true });
    await mobile.locator('.agent-toggle').tap();
    await mobile.locator('.island-input').waitFor();
    await mobile.locator('.xenos-socket .xenos').waitFor();
    await mobile.waitForTimeout(200);
    await mobile.screenshot({path:'evidence/personal/chat-mobile.png'});
    await mobile.close();
  }

  evidence.api = {
    total: apiPaths.length,
    unique: [...new Set(apiPaths)].sort(),
  };
  assert.deepEqual(evidence.errors, []);
  assert.deepEqual(evidence.externalRequests, []);
  record('no JS errors and no third-party traffic', {
    errors: evidence.errors.length,
    externalRequests: evidence.externalRequests.length,
  });
} catch (error) {
  evidence.failure = String(error.stack ?? error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
  await writeFile('evidence/personal/qualification.json', JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence, null, 2));
}
