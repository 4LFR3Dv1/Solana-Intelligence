// CLI-only sandbox. Never imported by the server or browser application.
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { generateKeyPairSigner, signBytes } from '@solana/kit';
import bs58 from 'bs58';
import assert from 'node:assert/strict';
import { dataFixture, swapProvider } from './simulation.mjs';
import { presenceApi } from '../server/presence-api.mjs';
import { intelligence, recoveryKey } from '../sdk/index.ts';
import { SOL } from '../server/trades.mjs';

function exampleMarket() {
  const fetchedAt = new Date().toISOString();
  const rows = [
    ['solana', 'SOL', 'Solana', 50, 5.9],
    ['bonk', 'BONK', 'Bonk', 0.00002, -3.4],
    ['jupiter-exchange-solana', 'JUP', 'Jupiter', 0.62, 2.7],
    ['raydium', 'RAY', 'Raydium', 2.5, 1.6],
  ];
  return {
    fetchedAt,
    assets: rows.map(([id, symbol, name, price, change24h], i) => ({
      id,
      symbol,
      name,
      price,
      change24h,
      observedAt: fetchedAt,
      tokenAddress: i ? null : SOL,
      liquidityUsd: 8000000,
      volume24h: 21000000 / (i + 1),
      marketCap: 24000000000 / (i + 1),
      rvol: 1.8 - i * 0.2,
      score: 60,
      signal: 'NORMAL',
      sparkline: Array.from(
        { length: 168 },
        (_, j) =>
          price *
          (1 +
            0.06 * Math.sin((j + i * 13) / 13) +
            0.02 * Math.cos(j / 2 + i) +
            0.014 * Math.sin(j / 3 + i) -
            0.03),
      ),
    })),
  };
}

export async function demoServer(cleanup) {
  const demo = await dataFixture({ after: (fn) => cleanup.push(fn) }, false);
  const { s, state, config, payer, env, transport, prefs } = demo;
  const origin = config.origin;
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const router = await swapProvider(payer.address);
  router.state.visible = true;
  state.creator = payer.address;
  state.dataPrice = '50';
  const snap = exampleMarket();
  const snapshot = async () => snap;
  const workspace = presenceApi({
    space: s,
    snapshot,
    liquidityOf: async () => null,
    providers: {
      data: { env, transport, rpc: config.rpc },
      swaps: router,
      seller: config,
    },
  });
  const agent = await generateKeyPairSigner();
  const customer = intelligence({
    origin,
    cluster: 'mainnet',
    recipient: payer.address,
    signer: agent,
    rpcUrl: origin + '/rpc',
    maxMicroUSDC: 50000n,
  });
  const token = await s.auth({
    action: 'register',
    handle: 'mara',
    password: randomUUID(),
    prefs: { ...prefs, assets: snap.assets.map((a) => a.id) },
  });
  const staticTypes = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.woff2': 'font/woff2',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.html': 'text/html',
  };
  const requests = [];
  state.terminal = async (req, res, url, send, read) => {
    try {
      const path = url.pathname;
      if (path === '/api/space') return await workspace.handle(req, res, url, send, read);
      if (path.startsWith('/api/x402/v1/'))
        return await workspace.economy.handle(
          req,
          res,
          url,
          (res, status, body) => {
            requests.push({ path, status });
            send(res, status, body);
          },
          read,
        );
      if (path === '/api/market') return send(res, 200, snap);
      if (path === '/api/global')
        return send(res, 200, {
          fetchedAt: snap.fetchedAt,
          marketCap: 2400000000000,
          volume24h: 84000000000,
          btcDominance: 55,
        });
      if (path === '/api/events') return send(res, 200, { events: [] });
      if (path === '/api/icons') return send(res, 200, {});
      if (path === '/api/autonomy') return send(res, 200, { enabled: false, memory: [] });
      if (path.startsWith('/api/')) return send(res, 200, {});
      const file = ['/', '/app', '/developers', '/explorer'].includes(path) ? '/index.html' : path;
      if (!/^\/(?:assets\/|brand\/)?[a-z0-9_.-]+$/i.test(file) || !staticTypes[extname(file)])
        return send(res, 404, {});
      const bytes = await readFile('dist' + file);
      res.writeHead(200, { 'Content-Type': staticTypes[extname(file)] });
      res.end(bytes);
    } catch {
      send(res, 404, {});
    }
  };
  async function buy(trace) {
    const listings = await customer.networkServices('@mara');
    const listing = listings.listings.find((l) => l.owner === 'mara' && l.coin === 'solana');
    assert.ok(listing?.available);
    const order = { service: listing.service, coin: 'solana', key: recoveryKey() };
    const delivery = await customer.request(order, async (offer) => {
      assert.equal(requests.at(-1).status, 402);
      await trace('HTTP 402 · Payment required', [
        'Report      ' + listing.symbol + ' / ' + listing.name,
        'Recipient   @' + listing.owner + ' · ' + offer.payTo.slice(0, 8) + '…',
        'Price       ' + Number(offer.amount) / 1e6 + ' USDC',
        'SHA-256     ' + offer.reportHash.slice(0, 24) + '…',
      ]);
      return offer.amount === '50000' && offer.payTo === payer.address;
    });
    assert.equal(delivery.status, 'delivered');
    assert.equal(delivery.receipt.payer, agent.address);
    assert.equal(delivery.receipt.payTo, payer.address);
    assert.equal(delivery.report.strategy.owner, 'mara');
    assert.equal((await customer.request(order)).receipt.transaction, delivery.receipt.transaction);
    assert.equal(requests.at(-1).status, 200);
    const signal = delivery.report.strategy;
    await trace('HTTP 200 · Verified delivery', [
      'Volume      ' + signal.value.toFixed(2) + signal.unit + ' the 7-day mean',
      'Threshold   ' + signal.threshold + signal.unit + ' · ' + (signal.met ? 'reached' : 'below threshold'),
      'SHA-256     ' + delivery.receipt.reportHash.slice(0, 24) + '…',
      'Retry       Same receipt · one payment',
    ]);
    assert.equal(workspace.economy.market.dashboard('mara').totals[0].amount, '50000');
    const before = await (await fetch(origin + '/api/x402/v1/explorer')).json();
    assert.equal(before.receipts.length, 0);
    const publication = delivery.publication;
    const response = await fetch(origin + '/api/x402/v1/publication', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': order.key,
      },
      body: JSON.stringify({
        id: delivery.id,
        revision: publication.revision,
        publish: true,
        signature: bs58.encode(await signBytes(agent.keyPair.privateKey, Buffer.from(publication.statement))),
      }),
    });
    assert.equal(response.status, 200);
    const after = await (await fetch(origin + '/api/x402/v1/explorer')).json();
    assert.equal(after.receipts[0].transactionId, delivery.receipt.transaction);
    return delivery.report.strategy;
  }
  function evidence() {
    const home = s.home('mara');
    assert.equal(home.wallet, payer.address);
    assert.equal(home.items.filter((i) => i.kind === 'swap').length, 1);
    assert.equal(home.items.find((i) => i.kind === 'swap').input, '10');
    assert.equal(home.items.filter((i) => i.kind === 'dataPurchase').length, 1);
    assert.equal(home.items.find((i) => i.kind === 'dataPurchase').microUSDC, 5000);
    assert.equal(s.profile('mara', null).posts.length, 0);
    assert.equal(router.state.sends, 1);
    assert.equal(state.settles, 2);
    return {
      mode: 'Simulation only',
      requests,
      simulatedSettlements: state.settles,
      simulatedSwaps: router.state.sends,
      publicJournalRecords: 0,
      realFundsMoved: 0,
    };
  }
  return { origin, token, payer, buy, evidence };
}
