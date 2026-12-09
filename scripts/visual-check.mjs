import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const evidence = { revision: process.env.GITHUB_SHA ?? 'local', source: 'coingecko-pro-api', checks: [], errors: [], externalRequests: [] };
const record = (name, detail = {}) => evidence.checks.push({ name, ...detail });
const origin = 'http://127.0.0.1:4173';

await mkdir('evidence', { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'inherit' });
let browser;

try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${origin}/api/health`)).ok) break; } catch {}
    if (i === 59) throw Error('preview unavailable');
    await new Promise(r => setTimeout(r, 250));
  }

  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  async function instrument(page) {
    page.on('pageerror', e => evidence.errors.push(e.message));
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/')) await route.continue();
      else { evidence.externalRequests.push(url); await route.abort(); }
    });
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, deviceScaleFactor: 1 });
  await instrument(page);
  await page.goto(origin);

  const canvas = page.getByTestId('radar-canvas');
  const island = page.getByTestId('living-island');
  const context = page.getByTestId('market-context');

  await canvas.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('canvas')?.width >= 300);
  await page.waitForFunction(() => /Market · 7 assets/.test(document.querySelector('[data-testid="market-context"]')?.textContent ?? ''), null, { timeout: 30000 });
  record('live snapshot rendered', { island: (await island.innerText()).replace(/\s+/g, ' ').trim().slice(0, 140) });

  const b = await canvas.boundingBox();
  const left = await page.locator('.hud-top-left').boundingBox();
  const right = await page.locator('.hud-top-right').boundingBox();
  assert.ok(left.x < b.x && right.x > b.x + b.width);
  record('desktop HUD horizontal', { canvas: b, left, right });
  await page.screenshot({ path: 'evidence/desktop.png', fullPage: true });

  await island.hover();
  await page.locator('.tactical-island.is-expanded').waitFor();
  await page.mouse.move(1, 1);
  await page.locator('.tactical-island.is-idle').waitFor({ timeout: 7000 });
  record('idle and expansion');

  await island.hover();
  const options = await page.getByLabel('ASSET', { exact: true }).locator('option').evaluateAll(ns => ns.map(n => n.value));
  assert.ok(options.length === 7, `expected 7 assets, got ${options.length}`);
  const target = options.find(s => s !== 'SOL') ?? options[0];
  await page.getByLabel('ASSET', { exact: true }).selectOption(target);
  await page.waitForFunction(sym => document.querySelector('[data-testid="market-context"]')?.textContent.trim().startsWith(`${sym} ·`), target);
  assert.equal(await canvas.getAttribute('data-focus'), target);
  record('focus retains the whole market', { target, options });

  await page.getByRole('button', { name: /investigate/i }).click();
  const finding = page.getByTestId('finding');
  await finding.waitFor({ timeout: 120000 });
  assert.equal(await finding.getAttribute('data-symbol'), target);
  assert.equal(await finding.getAttribute('data-source'), 'si:analyst');
  assert.equal(await island.getAttribute('data-phase'), 'finding');
  const findingText = await finding.innerText();
  assert.match(findingText, /RVOL/);
  assert.match(findingText, /CoinGecko/i);
  const vol = await page.locator('[data-widget="volume_surge"]').boundingBox();
  const ev = await page.locator('[data-widget="asset_evidence"]').boundingBox();
  assert.ok(vol.x + vol.width < b.x && ev.x > b.x + b.width);
  record('live evidence materialized beside the radar', { target, vol, ev, excerpt: findingText.replace(/\s+/g, ' ').slice(0, 160) });
  await page.screenshot({ path: 'evidence/investigation.png', fullPage: true });

  await page.getByRole('button', { name: /Close ASSET EVIDENCE/ }).click();
  assert.equal(await finding.count(), 0);
  await page.getByRole('button', { name: 'EVIDENCE', exact: true }).click();
  await finding.waitFor();
  record('reopen evidence');

  const header = page.locator('[data-widget="volume_surge"] header');
  const before = await header.boundingBox();
  await page.mouse.move(before.x + 20, before.y + 8);
  await page.mouse.down();
  await page.mouse.move(before.x + 60, before.y + 28, { steps: 5 });
  await page.mouse.up();
  assert.ok((await header.boundingBox()).x > before.x + 10);
  record('drag widget within workspace');

  await page.getByRole('button', { name: /FILTER SURGES/ }).click();
  await page.waitForFunction(() => /Market · \d+ assets/.test(document.querySelector('[data-testid="market-context"]')?.textContent ?? ''));
  const filtered = await context.innerText();
  assert.equal(await finding.count(), 0);
  record('filter invalidates prior evidence', { filtered });
  await page.screenshot({ path: 'evidence/surges.png', fullPage: true });

  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.waitForFunction(() => /Market · 7 assets/.test(document.querySelector('[data-testid="market-context"]')?.textContent ?? ''));

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await instrument(mobile);
  await mobile.goto(origin);
  await mobile.getByTestId('radar-canvas').waitFor({ timeout: 30000 });
  await mobile.getByRole('button', { name: 'Expand', exact: true }).tap();
  await mobile.getByLabel('ASSET', { exact: true }).selectOption(target);
  await mobile.getByRole('button', { name: /investigate/i }).tap();
  await mobile.getByTestId('finding').waitFor({ timeout: 120000 });
  const widths = await mobile.evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth, widgets: getComputedStyle(document.querySelector('.widget-tray')).flexDirection }));
  assert.ok(widths.body <= widths.viewport + 1, JSON.stringify(widths));
  assert.equal(widths.widgets, 'row');
  await mobile.screenshot({ path: 'evidence/mobile.png', fullPage: true });
  record('mobile horizontal widget tray', { widths });

  assert.deepEqual(evidence.errors, []);
  assert.deepEqual(evidence.externalRequests, []);
  record('no JS errors and no third-party traffic', { externalRequests: evidence.externalRequests.length });
} catch (error) {
  evidence.failure = String(error.stack ?? error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
  await writeFile('evidence/qualification.json', JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence, null, 2));
}
