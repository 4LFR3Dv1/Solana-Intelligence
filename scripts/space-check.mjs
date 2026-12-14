import { checkSurfaces, review } from './surface-check.mjs';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { generateKeyPairSync, sign } from 'node:crypto';
import { networks } from '../server/economy/solana.mjs';
import bs58 from 'bs58';

// Local fixtures exercise the production frontend, API, sessions and SQLite. No live calls.
const host = '127.0.0.1';
const port = Number(process.env.SI_TEST_PORT || 43763);
const origin = 'http://' + host + ':' + port;
const cg = createServer((req, res) => {
  const path = new URL(req.url, origin).pathname;
  if (path === '/rpc') {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const { method,params } = JSON.parse(raw);
      const responses = {
        getGenesisHash: networks.mainnet.network.slice(7),
        getTokenAccountsByOwner: {context:{slot:42},value:method==='getTokenAccountsByOwner' && params[1].programId.startsWith('Tokenz')?[{
          pubkey:networks.mainnet.asset,account:{owner:params[1].programId,data:{parsed:{info:{owner:params[0],mint:networks.devnet.asset,tokenAmount:{amount:'123456',decimals:4}}}}}
        }]:[]},
        getMultipleAccounts: { context: { slot: 42 }, value: [null, null, null] },
        getMinimumBalanceForRentExemption: 2039280,
      };
      res.end(JSON.stringify({ result: responses[method] }));
    });
    return;
  }
  const rows = [
    ['solana', 'sol', 'Solana', 140],
    ['bonk', 'bonk', 'Bonk', 0.00002],
    ['jupiter-exchange-solana', 'jup', 'Jupiter', 0.64],
    ['raydium', 'ray', 'Raydium', 2.4],
  ];
  const data =
    path === '/coins/markets'
      ? rows.map(([id, symbol, name, current_price], i) => ({
          id,
          symbol,
          name,
          current_price,
          total_volume: 10000 - i,
          market_cap: 90000000,
          price_change_percentage_24h: i * 2 - 3,
          last_updated: new Date().toISOString(),
          sparkline_in_7d: {
            price: Array.from(
              { length: 96 },
              (_, j) => current_price * (1 + 0.022 * Math.sin((j + i) / 5) + 0.011 * Math.sin(j / 2)),
            ),
          },
        }))
      : path.endsWith('/market_chart')
        ? { total_volumes: [], prices: [] }
        : path.includes('/onchain/')
          ? { data: { attributes: { total_reserve_in_usd: 120000 } } }
          : path === '/global'
            ? {
                data: {
                  total_market_cap: { usd: 90000000 },
                  total_volume: { usd: 3000000 },
                  market_cap_percentage: { btc: 50 },
                },
              }
            : {};
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
});
cg.listen(0, host);
await once(cg, 'listening');
const child = spawn(process.execPath, ['server/index.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    PORT: String(port),
    HOST: host,
    SI_SOLANA_RPC: 'http://' + host + ':' + cg.address().port + '/rpc',
    SI_SPACE_DB: ':memory:',
    SI_X402_NETWORK: 'off',
    SI_DATA_PURCHASES: '0',
    SI_RUNS_PATH: 'evidence/space-test-runs',
    SI_AGENT_BRIDGE_TOKEN: '',
    SI_TELEGRAM_BOT_TOKEN: '',
    SI_AUTONOMY: '0',
    SI_MONITOR: '1',
    COINGECKO_API_KEY: 'test',
    COINGECKO_BASE_URL: 'http://' + host + ':' + cg.address().port,
  },
});
child.stderr.pipe(process.stderr);
let browser;
const errors = [];
async function page(width, height) {
  const p = await browser.newPage({ viewport: { width, height } });
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });

  await p.route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(origin + '/')
      ? r.continue()
      : r.abort(),
  );
  return p;
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click();
const nav = (p, label) => p.locator('.si-nav [data-hint="' + label + '"]').click();
async function shot(p, name) {
  await p.waitForTimeout(320);
  await p.screenshot({ path: 'evidence/space-test-' + name + '.png' });
  assert(
    await p.evaluate(() =>
      [...document.querySelectorAll('.si-sheet,.si-start,.si-nav,.si-visit,.si-form')].every(
        (el) => el.scrollWidth <= el.clientWidth + 1,
      ),
    ),
    'overflow ' + name,
  );
}
async function create(p, handle) {
  await p.goto(origin + '/app');
  await p.getByPlaceholder('your_handle').fill(handle);
  await p.locator('input[type=password]').fill('temporary-test!');
  await shot(p, handle + '-setup');
  await click(p, 'Continue');
  await p.getByRole('button', { name: /RAY Raydium/ }).click();
  await click(p, 'Continue');
  await p.getByLabel('Agent name').fill('Nova');
  await click(p, 'Iris');
  await click(p, 'Continue');
  await click(p, 'Create workspace');
  await p.locator('.workspace .watchlist li').first().waitFor({ state: 'attached' });
  await shot(p, handle + '-home');
}
async function paper(p) {
  await p.getByPlaceholder('0.00').fill('100');
  await click(p, 'Review trade');
  await p.getByText('Pool reserves').waitFor();
  await shot(p, 'trade');
  await click(p, 'Practice portfolio · Simulation');
  await p.getByRole('button', { name: /Confirm paper buy/ }).click();
  await p.getByText('Paper trade recorded privately').waitFor();
}
try {
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('Server stopped');
    }),
  ]);
  await mkdir('evidence', { recursive: true });
  browser = await chromium.launch({ headless: true });
  const issues = await checkSurfaces({ origin, page, shot, nav, click });
  assert.equal(issues, 0, 'Automated accessibility violations');
  const a = await page(1440, 900),
    b = await page(390, 844);
  const pair = generateKeyPairSync('ed25519');
  const address = bs58.encode(pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  await a.exposeFunction('testProof', (bytes) => [...sign(null, Buffer.from(bytes), pair.privateKey)]);
  await a.addInitScript((address) => {
    window.phantom = {solana: {
      isPhantom:true,
      publicKey: address,
      connect: async () => {},
      signMessage: async (bytes) => {
        window.signCount=(window.signCount??0)+1;
        if(window.signCount===1)throw Object.assign(Error('Unexpected error'),{code:-32603});
        return { signature: new Uint8Array(await window.testProof([...bytes])) };
      },
    }};
  }, address);
  await create(a, 'alice');
  await nav(a, 'Wallet');
  await click(a, 'Connect Phantom');
  await a.getByText(/This message does not authorize transactions/).waitFor();
  assert.equal(await a.evaluate(()=>window.signCount??0),0);
  await click(a,'Sign ownership message');
  await a.getByText(/Phantom · Signature failed \(-32603\)/).waitFor();
  await click(a,'Sign ownership message');
  await a.getByText(address).waitFor();
  await a.locator('.holding').getByText('12.3456').waitFor();
  assert.equal(await a.getByText('Paper portfolio').count(),0);
  await a.locator('.funds').getByText(/Slot 42/).waitFor();
  assert.match(await a.locator('.funds').innerText(), /0.00203928 SOL/);
  await click(a, 'Close');
  await nav(a, 'Customize');
  await click(a, 'Canvas');
  await a.getByLabel('Swap desktop side panels').check();
  await click(a, 'Save changes');
  await a.locator('.workspace.si-reverse').waitFor();
  await a.reload();
  await a.locator('.workspace.si-reverse').waitFor();
  const widget = a.locator('[data-widget=volume_surge] header');
  const box = await widget.boundingBox();
  await a.mouse.move(box.x + 10, box.y + 5);
  await a.mouse.down();
  await a.mouse.move(box.x + 72, box.y + 31);
  const save = a.waitForResponse((r) => r.url().endsWith('/api/space') && r.request().method() === 'POST');
  await a.mouse.up();
  assert.equal((await save).status(), 200);
  await a.reload();
  await widget.waitFor();
  assert((await widget.boundingBox()).x > box.x + 35);
  await a.locator('.agent-toggle').click();
  await shot(a, 'agent');
  const input = a.getByLabel('Message Nova');
  await a.getByText('Check volume', { exact: true }).click();
  assert.match(await input.inputValue(), /volume/);
  await input.press('Escape');
  await a.locator('.agent-toggle').press('Enter');
  assert.match(await input.inputValue(), /volume/);
  await input.fill('Read SOL');
  await input.press('Enter');
  await a.locator('.island-chat .msg-text').filter({hasText:/over the past day/}).waitFor();
  await a.locator('.island-chat .chip-link').first().click();
  await a.locator('.citation-head').waitFor();
  await shot(a, 'agent-reply');
  assert.equal(await a.locator('.msg-run').count(),0);
  assert.doesNotMatch(await a.locator('.island-chat').innerText(), /LLMRouter|No validated model answer|\/coins\//);
  await click(a, 'Clear chat');
  await a.locator('.intro').waitFor();
  await a.locator('.agent-toggle').click();
  await nav(a, 'Trade');
  await paper(a);
  await click(a, 'Publish profile');
  await a.locator('.si-confirm button').first().click();
  await click(a, 'Publish profile');
  await a.locator('.si-confirm .approve').click();
  await click(a, 'Publish');
  await a.locator('.si-confirm .approve').click();
  await click(a, 'Investigate SOL & save evidence');
  await a.getByText('Market evidence saved privately').waitFor();
  await click(a, 'Publish');
  await a.locator('.si-confirm .approve').click();
  await a.getByRole('button', { name: 'Withhold', exact: true }).nth(1).waitFor();
  await shot(a, 'journal');
  await create(b, 'bob');
  await nav(b, 'Market panels');
  await b.locator('.si-market-panels .watchlist li').first().waitFor();
  await shot(b, 'panels');
  await click(b, 'Close');
  const cross = await b.request.post(origin + '/api/space', {
    headers: { 'x-si': 'workspace' },
    data: { actor: 'alice', action: 'visible', value: false },
  });
  assert.equal(cross.status(), 409);
  const foreign = await b.request.post(origin + '/api/space', {
    headers: { 'x-si': 'workspace', origin: 'https://other.invalid' },
    data: { actor: 'bob', action: 'visible', value: true },
  });
  assert.equal(foreign.status(), 403);
  const publicInfo = await (await b.request.get(origin + '/api/space?profile=alice')).json();
  assert(!JSON.stringify(publicInfo).includes(address));
  const direct = origin + '/@alice/' + publicInfo.posts[0].id;
  const guest = await page(1024, 765);
  await guest.goto(direct);
  await guest.locator('.si-card').waitFor();
  await guest.locator('.shared-flow .flow-entry').first().waitFor();
  assert.equal(await guest.getByText('Overlay my journal').count(), 0);
  await click(guest, 'Sign in to follow or clone');
  await guest.getByText('Welcome back.').waitFor();
  await guest.close();
  const native = await page(1280, 800);
  await native.goto(origin + '/app');
  await native.getByPlaceholder('your_handle').fill('native');
  await native.locator('input[type=password]').fill('temporary-test!');
  await click(native, 'Use default layout');
  await native.locator('.si-nav').waitFor();
  assert.deepEqual((await (await native.request.get(origin + '/api/space')).json()).prefs.assets, []);
  for (const [width, height] of [
    [1280, 720],
    [1024, 760],
    [901, 680],
    [390, 740],
    [320, 640],
  ]) {
    await native.setViewportSize({ width, height });
    await native.locator('.agent-toggle').click();
    await native.getByText('Check volume', { exact: true }).click();
    await shot(native, 'agent-' + width);
    const layoutOK = await native.evaluate(() => {
      const panels = ['.flow-head', '.flow-sub', '.toolbar', '.si-nav', '.island', '.island-composer'];
      return panels.every((key) => {
        const el = document.querySelector(key);
        const rect = el.getBoundingClientRect();
        return (
          el.scrollWidth <= el.clientWidth + 1 &&
          rect.left >= 0 &&
          rect.right <= innerWidth + 1 &&
          rect.top >= 0 &&
          rect.bottom <= innerHeight
        );
      });
    });
    assert(layoutOK, 'agent or toolbar overflow at ' + width);
    await native.keyboard.press('Escape');
    await click(native, '24H');
    assert.equal(await native.locator('.flow-windows [aria-pressed=true]').innerText(), '24H');
    await click(native, '3D');
    assert.equal(await native.locator('.flow-windows [aria-pressed=true]').innerText(), '3D');
  }
  await native.locator('[aria-label="Focus asset"]').click();
  await native.locator('.si-choice-list [data-value="BONK"]').click();
  await native.locator('.agent-toggle').click();
  await native.getByText('Explain BONK', { exact: true }).click();
  assert.match(await native.locator('.island-input').inputValue(), /BONK/);
  await native.close();
  await b.goto(direct);
  await b.locator('.si-card').waitFor();
  assert.equal(await b.locator('.si-card').count(), 1);
  await b.goto(origin + '/@alice');
  await click(b, 'Follow');
  await b.getByText('Unfollow').waitFor();
  await shot(b, 'visit');
  await b.locator('.shared-flow .flow-entry').first().click();
  await b
    .locator('.flow-note')
    .getByText(/@alice/)
    .waitFor();
  await click(b, 'Open record');
  assert(await b.evaluate(() => document.activeElement.id.startsWith('post-')));
  await click(b, 'Clone workspace');
  await b.locator('.si-confirm .approve').click();
  await b.locator('.si-nav').waitFor();
  const bob = await (await b.request.get(origin + '/api/space')).json();
  assert.equal(bob.prefs.mirror, true);
  assert.equal(bob.wallet, null);
  assert.equal(bob.items.length, 0);
  await nav(b, 'Network');
  await click(b, 'Following');
  await click(b, 'Review copy');
  await paper(b);
  assert.equal(await b.getByText('Paper trade', { exact: true }).count(), 1);
  await b.reload();
  await b.getByText('Welcome back.').waitFor();
  await b.getByRole('button', { name: /Replay from SOL activity/ }).click();
  await b.getByRole('slider', { name: 'Replay position' }).waitFor();
  await click(b, 'Exit replay');
  await nav(b, 'Activity');
  await click(b, 'Mark seen');
  await b.getByText('No new records.').waitFor();
  await click(b, 'Close');
  await b.goto(origin + '/@alice');
  const overlay = b.getByLabel('Overlay my journal');
  await overlay.check();
  const marker = b.locator('.shared-flow .flow-entry').first();
  await b.getByRole('button', { name: /Open SOL .*3$/ }).waitFor();
  await marker.click();
  await click(b, 'Next entry');
  await click(b, 'Next entry');
  assert.match(await b.locator('.flow-note').innerText(), /Private overlay/);
  await overlay.uncheck();
  assert.equal(await b.locator('.flow-note').count(), 0);
  await click(a, 'Close');
  await nav(a, 'Network');
  await click(a, 'Publish');
  await a.locator('.net-consent input').check();
  await shot(a, 'network-publish');
  assert.equal(await review(a, 'Network publication'), 0);
  await click(a, 'Publish strategy');
  await a.getByText('Strategy published in Network').waitFor();
  assert.equal((await a.request.get(origin+'/agents/alice')).status(),404);
  await click(a, 'Enable public indexing');
  await a.getByText('Remove from directory').waitFor();
  const directory=await page(320,700);
  await directory.goto(origin+'/marketplace');
  await directory.getByRole('link',{name:/SOL · Drawdown risk/}).click();
  const published=directory.url();
  assert.ok(published.includes('/services/'));
  assert.equal(await review(directory,'Public service'),0);
  await shot(directory,'service-mobile');
  await directory.getByRole('link',{name:'Review in terminal ↗'}).click();
  await directory.getByPlaceholder('your_handle').waitFor();
  await directory.close();
  await shot(a, 'network-studio');
  assert.equal(await review(a, 'Network studio'), 0);
  await b.reload();
  await click(b, 'View in Network');
  await b.getByText('SOL · Drawdown watch').waitFor();
  await shot(b, 'network-discover');
  assert.equal(await review(b, 'Network discovery'), 0);
  await click(b, 'Review strategy');
  await b.setViewportSize({ width: 320, height: 690 });
  await shot(b, 'network-review');
  assert.equal(await review(b, 'Network review'), 0);
  const apiPage = await page(320, 780);
  const strategy = await b.getByText('Use this strategy via API', { exact: false }).getAttribute('href');
  await apiPage.goto(origin + strategy);
  await apiPage.getByText(/Free strategy. Returns a report/).waitFor();
  await click(apiPage, 'MCP');
  const toolCall = JSON.parse(await apiPage.locator('pre').innerText());
  assert.equal(toolCall.arguments.service, 'network/' + strategy.split('=')[1]);
  assert.equal(toolCall.arguments.coin, 'solana');
  assert.equal(await review(apiPage, 'Network API at 320px'), 0);
  assert(await apiPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await apiPage.close();
  await click(b, 'Start watch');
  await b.getByText('Delegated watches').waitFor();
  await shot(b, 'network-grant');
  assert.equal(await review(b, 'Delegation'), 0);
  await click(b, 'Revoke watch');
  await b.getByText('Watch revoked', { exact: true }).waitFor();
  await click(b, 'Browse');
  await click(b, 'Review strategy');
  await click(b, 'Run free strategy');
  await b.getByText('Private strategy result').waitFor();
  await b.getByText('Evidence and limitations').click();
  await shot(b, 'network-delivery');
  await b.setViewportSize({ width: 390, height: 844 });
  await click(b, 'Close');
  await click(a, 'Withdraw listing');
  await a.getByText('My strategies · 0').waitFor();
  assert.equal((await a.request.get(published)).status(),404);
  await click(a, 'Close');
  await nav(a, 'Profile and journal');
  assert.equal((await (await b.request.get(origin + '/api/x402/v1/network')).json()).listings.length, 0);
  await b.goto(origin + '/app');
  await b.getByText('Welcome back.').waitFor();
  await click(b, 'Mark seen');
  await b.getByText('No new records.').waitFor();
  await click(b, 'Close');
  await b.goto(origin + '/app');
  await nav(b, 'Profile and journal');
  await click(b, 'Sign out');
  await click(b, 'Sign in');
  await b.getByPlaceholder('your_handle').fill('bob');
  await b.locator('input[type=password]').fill('temporary-test!');
  await click(b, 'Sign in');
  await b.locator('.si-nav').waitFor();
  await click(a, 'Withhold profile');
  await a.locator('.si-confirm .approve').click();
  await a.getByText('Publish profile').waitFor();
  await b.goto(origin + '/@alice');
  await b.getByText('Profile or post unavailable').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'PASS · isolated desktop + mobile · setup / research / publish / follow / clone / paper copy / return / network / revoke',
  );
} catch (e) {
  for (const ctx of browser?.contexts() ?? [])
    for (const p of ctx.pages()) {
      console.log((await p.locator('body').innerText()).slice(0, 750));
      await p.screenshot({ path: 'evidence/space-test-failure-' + p.viewportSize().width + '.png' });
    }
  throw e;
} finally {
  await browser?.close();
  child.kill();
  cg.close();
}
