import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import {
  partiallySignTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  signBytes,
} from '@solana/kit';
import { demoServer } from './demo-server.mjs';
import { defaults } from '../src/preferences.js';

const live = process.argv.includes('--live');
const quick = process.argv.includes('--check');
const capture = process.argv.includes('--remaster') ? 'remaster' : 'combined';
const dir = 'evidence/submission/' + (quick ? 'test' : live ? capture : 'local');
await mkdir(dir, { recursive: true });
const cleanup = [];
const errors = [];
let browser, page;
const size = { width: 1440, height: 990 };
const stamp = () => new Date().toISOString();
const evidence = { started: stamp(), live: [], steps: [] };
const run = promisify(execFile);
try {
  const sim = await demoServer(cleanup);
  let real;
  if (live) {
    const server = spawn(process.execPath, ['--env-file=.env.local', 'server/index.mjs'], {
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
    cleanup.push(() => server.kill());
    real = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Server timeout')), 20000);
      server.once('exit', () => {
        clearTimeout(timeout);
        reject(Error('Live server stopped'));
      });
      server.stdout.on('data', (chunk) => {
        const url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        if (url) {
          clearTimeout(timeout);
          resolve(url);
        }
      });
    });
  }
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: size,
    locale: 'en-US',
    ...(!quick && { recordVideo: { dir, size } }),
  });
  if (live) {
    const prefs = {
      ...defaults(),
      assets: [
        'solana',
        'jupiter-exchange-solana',
        'bonk',
        'raydium',
        'pyth-network',
        'dogwifcoin',
        'jito-governance-token',
      ],
    };
    const reg = await context.request.post(real + '/api/space', {
      headers: { 'x-si': 'workspace' },
      data: { action: 'register', handle: 'mara', password: randomUUID(), prefs },
    });
    assert.equal(reg.status(), 200);
    assert.equal((await (await context.request.get(real + '/api/x402/v1/services')).json()).enabled, false);
    const market = await (await context.request.get(real + '/api/market')).json();
    assert(market.assets?.some((a) => a.id === 'solana'));
    evidence.live.push({ source: 'CoinGecko subscription', at: market.fetchedAt });
  }
  await context.route('**/*', async (route) => {
    const request = route.request(),
      u = new URL(request.url());
    if (![sim.origin, real].includes(u.origin)) return route.abort();
    if (u.origin === real && request.method() === 'POST') {
      const action = request.postDataJSON()?.action;
      if (
        u.pathname !== '/api/space' ||
        !['review', 'quoteSwap', 'analyze', 'offerData', 'saveReport'].includes(action)
      )
        return route.abort();
    }
    return route.continue();
  });
  const stages = [];
  await context.exposeBinding('localSign', async ({ frame }, kind, bytes) => {
    assert.equal(new URL(frame.url()).origin, sim.origin);
    const wire = Uint8Array.from(bytes);
    if (kind === 'message') {
      assert.match(Buffer.from(wire).toString(), /does not authorize transactions/);
      return [...(await signBytes(sim.payer.keyPair.privateKey, wire))];
    }
    const transaction = getTransactionDecoder().decode(wire);
    const result = await partiallySignTransaction([sim.payer.keyPair], transaction);
    stages.push(kind);
    return [...getTransactionEncoder().encode(result)];
  });
  await context.addInitScript(
    ({ origin, address }) => {
      if (window === window.top) return;
      const pointer = (type, e) => parent.postMessage({ type, x: e.clientX, y: e.clientY }, '*');
      window.addEventListener('mousemove', (e) => pointer('pointer', e), true);
      window.addEventListener('pointerdown', (e) => pointer('click', e), true);
      if (location.origin !== origin) return;
      const account = {
        address,
        chains: ['solana:mainnet'],
        features: ['solana:signTransaction', 'solana:signMessage'],
      };
      async function sign(kind, bytes) {
        const el = document.createElement('dialog');
        el.style.cssText =
          'color:#f7f4ff;background:#201d2b;padding:32px;border:1px solid #70658c;border-radius:24px;width:410px;margin:auto;box-shadow:0 0 0 100vw #050311b5;font:16px/1.5 Manrope, sans-serif';
        const title =
          kind === 'message'
            ? 'Verify wallet ownership'
            : kind === 'payment'
              ? 'Pay 0.005 USDC for SOL data'
              : 'Swap 10 USDC for SOL';
        el.innerHTML =
          '<small style="color:#b7ffbb;letter-spacing:2px">TEST WALLET · SIMULATION</small><h2 style="margin:16px 0">' +
          title +
          '</h2><p style="color:#d1cbdc">This local signature uses an ephemeral test key. No funds can move.</p><button style="border:none;color:#12101c;background:#bea6ff;font-weight:700;width:100%;border-radius:12px;padding:14px;margin-top:20px;cursor:pointer">Approve test signature</button>';
        document.body.append(el);
        el.showModal();
        await new Promise((resolve) => (el.querySelector('button').onclick = resolve));
        el.close();
        el.remove();
        return Uint8Array.from(await window.localSign(kind, Array.from(bytes)));
      }
      window.addEventListener('wallet-standard:app-ready', ({ detail }) =>
        detail.register({
          name: 'Demo wallet',
          version: '1.0.0',
          accounts: [account],
          chains: account.chains,
          features: {
            'standard:connect': { connect: async () => ({ accounts: [account] }) },
            'solana:signMessage': {
              signMessage: async ({ message }) => [{ signature: await sign('message', message) }],
            },
            'solana:signTransaction': {
              signTransaction: async ({ transaction }) => [
                { signedTransaction: await sign(transaction[0] === 2 ? 'payment' : 'swap', transaction) },
              ],
            },
          },
        }),
      );
    },
    { origin: sim.origin, address: sim.payer.address },
  );
  page = await context.newPage();

  page.setDefaultTimeout(14000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.url().endsWith('/api/space') && !r.ok())
      console.log('Workspace HTTP', r.status(), r.request().postDataJSON()?.action);
  });
  const video = page.video();
  await page.route(sim.origin + '/stage', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><style>
 body{margin:0;background:#100f16;color:white;font:22px Arial}
 iframe{border:0;display:block;width:100%;height:900px;background:#100f16}
 footer{box-sizing:border-box;display:flex;gap:26px;height:90px;align-items:center;padding:0 36px;background:#15121f;border-top:1px solid #353045}
 b{font:700 14px monospace;letter-spacing:1px;padding:10px 13px;border:1px solid currentColor;border-radius:24px;white-space:nowrap}
 em{font-style:normal;letter-spacing:-.2px}
 i{position:fixed;top:0;left:0;pointer-events:none;z-index:10;width:16px;height:16px;border-radius:50%;background:#cdb7ff;border:2px solid #17121e;box-shadow:0 0 0 5px #bea6ff44;transform:translate(-50px,-50px)}
 </style><iframe title="Product"></iframe><footer><b></b><em></em></footer><i></i>
 <script>window.addEventListener('message',({data})=>{if(data.type!=='pointer'&&data.type!=='click')return;const el=document.querySelector('i');el.style.transform='translate('+(data.x-10)+'px,'+(data.y-10)+'px)';if(data.type==='click')el.animate([{boxShadow:'0 0 0 3px white'},{boxShadow:'0 0 0 22px transparent'}],400)})</script></html>`,
    }),
  );
  await page.goto(sim.origin + '/stage');
  const p = page.frameLocator('iframe');
  const wait = (ms) => page.waitForTimeout(quick ? Math.min(360, ms) : ms);
  const btn = (name) => p.getByRole('button', { name, exact: true }).first();
  const nav = (title) => p.locator('.si-nav [data-hint="' + title + '"]');
  async function click(target) {
    const el = typeof target === 'string' ? btn(target) : target;
    await el.scrollIntoViewIfNeeded();
    await el.hover();
    await wait(340);
    await el.click();
    await wait(540);
  }
  async function chapter(text, isLive = false) {
    console.log(text);
    evidence.steps.push({ text, at: stamp() });
    await page.evaluate(
      ({ text, isLive }) => {
        const label = document.querySelector('footer b');
        label.textContent = isLive ? 'LIVE DATA  /  READ ONLY' : 'LOCAL SIMULATION  /  NO FUNDS';
        label.style.color = isLive ? '#8ee7ca' : '#c7aeff';
        document.querySelector('footer em').textContent = text;
      },
      { text, isLive },
    );
  }
  async function goto(url) {
    await page.locator('iframe').evaluate((frame, url) => (frame.src = url), url);
    await page.waitForFunction((url) => document.querySelector('iframe').src === url, url);
  }
  async function shot(name) {
    await wait(700);
    await page.screenshot({ path: dir + '/' + name + '.png' });
  }
  const readText = (text) => p.getByText(text, { exact: true }).first().waitFor();
  const approve = async () => {
    await btn('Approve test signature').waitFor();
    await wait(1450);
    await click('Approve test signature');
  };
  if (live) {
    await chapter('What changed in SOL, and how much could I receive for 10 USDC?', true);
    await goto(real + '/app');
    await btn('Investigate SOL').waitFor();
    await wait(3100);
    await shot('market-flow');
    await chapter('Replay follows actual price samples. Xenos calls out moves as they happen.', true);
    await click('Replay');
    await p.getByRole('slider', { name: 'Replay position' }).waitFor();
    await wait(4300);
    await click('Exit replay');
    await chapter(
      'Xenos checks seven days of CoinGecko prices and compares trading volume with reserves.',
      true,
    );
    await click('Investigate SOL');
    await readText('Largest interval move · 7d');
    await wait(2400);
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = page.waitForResponse(
        (r) =>
          r.url() === real + '/api/space' &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON().action === 'offerData',
      );
      await click('Check data price');
      const response = await res;
      if (response.ok()) break;
      if (response.status() !== 503 || attempt === 2) throw Error('No unsigned CoinGecko offer');
      await wait(1500);
    }
    await readText('0.005 USDC');
    await p.getByText(/Price preview only/).waitFor();
    evidence.live.push({ source: 'CoinGecko x402', offer: '0.005 USDC', paid: false });
    await chapter(
      'CoinGecko offers a fresh on-chain reading for 0.005 USDC. Checking the price is free.',
      true,
    );
    await shot('research');
    await wait(2300);
    await click('Save market evidence');
    await readText('Market evidence saved privately');
    await wait(1150);
    await click(p.locator('.si-sheet').getByRole('button', { name: 'Trade', exact: true }).first());
    await p.locator('.trade-size').fill('10');
    await chapter('Compare the market estimate with a real Jupiter route. No wallet is connected.', true);
    await click('Review trade');
    await click('Get Jupiter quote');
    await readText('Jupiter · Preview');
    const preview = await p.locator('.swap-route').innerText();
    assert.match(preview, /10 USDC[\s\S]*SOL/);
    evidence.live.push({ source: 'Jupiter V2', preview });
    await shot('quote');
    await wait(2800);
    const summary = await (await context.request.get(real + '/api/space')).json();
    assert.equal(summary.dataPurchases.used, 0);
    assert.equal(summary.wallet, null);
    await goto('about:blank');
  }
  await context.clearCookies();
  await context.addCookies([
    { url: sim.origin, name: 'si_session', value: sim.token, httpOnly: true, sameSite: 'Lax' },
  ]);
  await chapter('Switching to a sandbox. A temporary wallet proves ownership with one signed message.');
  await goto(sim.origin + '/app');
  await btn('Investigate SOL').waitFor();
  await click(nav('Wallet'));
  await click('Connect Demo wallet');
  await click('Sign ownership message');
  await approve();
  await readText('Address verified');
  await wait(1300);
  await click('Close');
  await chapter('Mara set a 0.005 USDC daily data limit. Xenos still needs approval for this purchase.');
  await click('Investigate SOL');
  await click('Check data price');
  await click('Review 0.005 USDC in wallet');
  await approve();
  await readText('On-chain evidence saved privately.');
  await chapter('The journal keeps the data and receipt private. Sharing a profile will leave both hidden.');
  await shot('data-receipt');
  await wait(2100);
  await click('Publish profile');
  await click(p.locator('.si-confirm .approve'));
  await p.getByText('Withhold profile', { exact: true }).first().waitFor();
  await click('Close');
  await click(nav('Network'));
  await click('Publish');
  await chapter(
    'Mara offers a volume check to other agents. It compares today’s volume with the seven-day mean.',
  );
  await p.locator('.net-form .si-choice').nth(1).click();
  await p.locator('.si-choice-list [data-value="volume"]').click();
  await p.locator('.net-form .si-choice').nth(2).click();
  await p.locator('.si-choice-list [data-value="50000"]').click();
  await click(p.locator('.net-consent input[required]'));
  await shot('strategy');
  await wait(1700);
  await click('Publish strategy');
  await readText('Strategy published in Network');
  await wait(1250);
  await chapter(
    'An external TypeScript agent requests the report, approves 0.05 USDC and verifies delivery.',
  );
  const result = await sim.buy(async (title, lines) => {
    await page.evaluate(
      ({ title, lines }) => {
        let el = document.querySelector('aside');
        if (!el) {
          el = document.createElement('aside');
          el.style.cssText =
            'position:absolute;top:230px;left:380px;width:680px;background:linear-gradient(135deg,#292234,#15121e);border:1px solid #80689e;box-shadow:0 30px 80px #0009;border-radius:26px;box-sizing:border-box;padding:44px';
          el.innerHTML =
            '<b style="font-size:14px;color:#c7afff">TYPESCRIPT SDK  /  LOCAL AGENT</b><h2></h2><pre style="color:#caf6e9;line-height:1.9;font:21px/2 monospace"></pre>';
          document.body.append(el);
        }
        el.querySelector('h2').textContent = title;
        el.querySelector('pre').textContent = lines.join('\n');
      },
      { title, lines },
    );
    await wait(2600);
  });
  assert.equal(result.rule, 'volume');
  await page.locator('aside').evaluate((el) => el.remove());
  await click('Browse');
  await click('Studio');
  await p.getByText('Latest sales', { exact: true }).waitFor();
  await chapter('One sale, even after a retry. The full price goes to the creator.');
  await shot('studio');
  await wait(2000);
  await click('Close');
  await click(nav('Trade'));
  await chapter(
    'A swap has its own approval. Jupiter builds the route and the app checks the wallet changes.',
  );
  await p.locator('.trade-size').fill('10');
  await click('Review trade');
  await click('Get Jupiter quote');
  await click('Simulate with linked wallet');
  await readText('Jupiter · Simulated');
  await shot('simulation');
  await wait(1800);
  await click('Sign & send · 10 USDC');
  await approve();
  await readText('Swap finalized on Solana');
  await chapter('The app checks the simulated balances and fees before it saves the receipt.');
  await shot('swap');
  await wait(2400);
  await goto(sim.origin + '/explorer');
  await p.locator('.tx').waitFor();
  await chapter(
    'Only the receipt the agent explicitly published appears here. The wallet journal stays private.',
  );
  await shot('explorer');
  await wait(2600);
  assert.deepEqual(stages, ['payment', 'swap']);
  assert.deepEqual(errors, []);
  Object.assign(evidence, { sandbox: sim.evidence(), finished: stamp() });
  await context.close();
  page = null;
  if (video) {
    const path = await video.path();
    const target = dir + '/solana-intelligence.mp4';
    await run(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-i',
        path,
        // Skip the blank browser frame and initial workspace transition.
        '-ss',
        '1.2',
        '-an',
        '-c:v',
        'libx264',
        '-threads',
        '4',
        '-crf',
        '17',
        '-preset',
        'fast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        target,
      ],
      { windowsHide: true },
    );
    const { stdout } = await run(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', target],
      { windowsHide: true },
    );
    evidence.seconds = Number(stdout);
    assert.ok(evidence.seconds > 30 && evidence.seconds <= 180);
  }
  await writeFile(dir + '/evidence.json', JSON.stringify(evidence, null, 2));
  console.log('PASS', dir, evidence.seconds ?? 'functional check');
} catch (error) {
  if (page && !page.isClosed()) {
    console.log(
      (
        await page
          .frameLocator('iframe')
          .locator('body')
          .innerText({ timeout: 1500 })
          .catch(() => '')
      ).slice(-630),
    );
    await page.screenshot({ path: dir + '/failure.png' }).catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  for (const close of cleanup) close();
}
