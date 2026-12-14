import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { defaults } from '../src/preferences.js';

const dir = 'evidence/personal/economy';
await mkdir(dir, { recursive: true });
const child = spawn(process.execPath, ['--env-file=.env.local', 'server/index.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: '0',
    SI_SPACE_DB: ':memory:',
    SI_MONITOR: '0',
    SI_TELEGRAM_BOT_TOKEN: '',
    SI_AUTONOMY: '0',
    SI_DATA_PURCHASES: '0',
    SI_X402_NETWORK: 'off',
    SI_JUPITER_EXECUTION: '0',
  },
});
let browser;
const evidence = { at: new Date().toISOString(), mode: 'Read-only live offers, no wallet', captures: [] };
try {
  const origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Test server start timeout')), 15000);
    child.on('exit', () => {
      clearTimeout(timer);
      reject(Error('Server stopped'));
    });
    child.on('error', reject);
    child.stdout.on('data', (chunk) => {
      const url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) {
        clearTimeout(timer);
        resolve(url);
      }
    });
  });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 880 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const actions = [];
  await page.route('**/api/space', (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const action = req.postDataJSON().action;
      actions.push(action);
      if (!['analyze', 'offerData', 'saveReport', 'review', 'quoteSwap'].includes(action))
        return route.abort();
    }
    return route.continue();
  });
  const get = async (path) => (await page.request.get(origin + path)).json();
  const catalog = await get('/api/x402/v1/services');
  assert.equal(catalog.enabled, false);
  assert.equal(catalog.services.length, 4);
  const reg = await page.request.post(origin + '/api/space', {
    headers: { 'x-si': 'workspace' },
    data: { action: 'register', handle: 'preview', password: randomUUID(), prefs: defaults() },
  });
  assert.equal(reg.status(), 200);
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  async function capture(name, selector) {
    for (const [width, height] of [
      [1366, 880],
      [390, 844],
      [320, 670],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      if (selector) await page.locator(selector).evaluate((e) => e.scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(460);
      const fits = await page.locator('.si-sheet').evaluate((e) => e.clientWidth === e.scrollWidth);
      assert.ok(fits, 'Overflow in ' + name + ' at ' + width);
      const file = name + '-' + width + '.png';
      await page.screenshot({ path: dir + '/' + file });
      evidence.captures.push(file);
    }
    await page.setViewportSize({ width: 1366, height: 880 });
  }

  await page.goto(origin + '/app');
  await click('Investigate SOL');
  await page.getByText('Largest interval move · 7d', { exact: true }).waitFor();
  await click('Check data price');
  await page.getByText('0.005 USDC', { exact: true }).waitFor();
  await page.getByText(/Price preview only/).waitFor();
  await capture('research');
  await click('Save market evidence');
  await page.getByText('Market evidence saved privately').waitFor();
  await page.locator('.si-sheet').getByRole('button', { name: 'Trade', exact: true }).click();
  await page.locator('.trade-size').fill('10');
  for (const side of ['Buy', 'Sell']) {
    if (side === 'Sell') await click(side);
    assert.equal(await page.locator('.swap-route').count(), 0);
    await click('Review trade');
    await click('Get Jupiter quote');
    await page.getByText('Jupiter · Preview').waitFor();
    assert.equal(await page.getByText(/Sign & send/).count(), 0);
    const text = await page.locator('.swap-route').innerText();
    assert.match(text, side === 'Buy' ? /10 USDC[\s\S]+SOL/ : /SOL[\s\S]+USDC/);
    evidence[side] = text;
    await capture(side.toLowerCase(), '.swap-route');
  }
  const home = await get('/api/space');
  assert.equal(home.swaps.length, 0);
  assert.equal(home.items.length, 1);
  assert.equal(home.items[0].kind, 'investigation');
  assert.equal(home.items[0].shared, false);
  assert.equal(home.cents, 1000000);
  assert.equal(home.dataPurchases.used, 0);
  assert.deepEqual(errors, []);
  await writeFile(
    dir + '/checks.json',
    JSON.stringify({ ...evidence, actions, spentMicroUSDC: home.dataPurchases.used }, null, 2),
  );
  console.log('PASS · CoinGecko 402 · private evidence · Jupiter buy / sell · 3 widths · zero spend');
} finally {
  child.kill();
  await browser?.close();
}
