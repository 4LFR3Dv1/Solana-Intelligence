import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { signBytes } from '@solana/kit';
import { generateKeyPairSigner, getTransactionDecoder, getTransactionEncoder } from '@solana/kit';
import { encodePaymentSignatureHeader, decodePaymentResponseHeader } from '@x402/core/http';
import bs58 from 'bs58';
import { economyApi } from '../server/economy/seller.mjs';
import { investigate, digest } from '../server/economy/intelligence.mjs';
import { defaults } from '../src/preferences.js';
import { intelligence, recoveryKey } from '../sdk/index.ts';
import { partiallySignTransaction } from '@solana/kit';
import { fixture, dataFixture } from '../scripts/simulation.mjs';

const key = () => randomBytes(32).toString('hex');
test('OpenAPI and MCP expose the same services, estimates never settle', async (t) => {
  const { config, state } = await fixture(t);
  const api = await (await fetch(config.origin + '/api/x402/v1/openapi.json')).json();
  assert.equal(api.openapi, '3.1.0');
  const agent = new Client({ name: 'test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['sdk/mcp.mjs'],
    env: { SI_API_ORIGIN: config.origin },
  });
  await agent.connect(transport);
  t.after(() => agent.close());
  const call = async (name, args = {}) =>
    JSON.parse((await agent.callTool({ name, arguments: args })).content[0].text);
  const catalog = await call('si_services');
  for (const s of catalog.services) assert.equal(api.paths[s.path].post['x-price-micro-usdc'], s.amount);
  const result = await call('si_preview', { service: 'risk', coin: 'solana' });
  assert.equal(result.amount, '25000');
  assert.equal(result.charged, false);
  assert.deepEqual((await call('si_explorer')).receipts, []);
  assert.deepEqual((await call('si_network')).listings, []);
  assert.ok(api.paths['/api/x402/v1/network/{id}']);
  assert.equal(state.settles, 0);
});

test('Explorer requires separate payer consent and rejects signatures from before withdrawal', async (t) => {
  const { config, request, sign, offer, payer, sponsor } = await fixture(t);
  const secret = key();
  const receipt = (await request(secret, await sign(await offer(secret)))).body;
  const { statement, revision } = receipt.publication;
  const list = async () => (await fetch(config.origin + '/api/x402/v1/explorer')).json();
  const change = (data) =>
    request(secret, null, { id: receipt.id, revision, publish: true, ...data }, 'publication');
  const signature = async (signer) =>
    bs58.encode(await signBytes(signer.keyPair.privateKey, Buffer.from(statement)));
  assert.deepEqual((await list()).totals, []);
  assert.equal((await change({ signature: await signature(sponsor) })).status, 403);
  const proof = await signature(payer);
  assert.equal((await change({ signature: proof })).status, 200);
  const view = await list();
  assert.equal(view.totals[0].amount, '50000');
  assert.equal(view.receipts[0].transactionId, receipt.receipt.transaction);
  assert(!JSON.stringify(view).includes(payer.address));
  assert(!JSON.stringify(view).includes(receipt.id));
  assert.equal((await change({ revision: 1, publish: false })).status, 200);
  assert.deepEqual((await list()).receipts, []);
  assert.equal((await change({ revision: 2, signature: proof })).status, 403);
});
test('a workspace saves the reviewed report exactly once and publication excludes private findings', async (t) => {
  const { s } = await fixture(t);
  for (const h of ['alice', 'bob'])
    s.run('INSERT INTO accounts(handle,prefs) VALUES(?,?)', h, JSON.stringify(defaults()));
  const report = { findings: { sensitive: 'private' } };
  const draft = s.draftReport('alice', { coin: 'solana', symbol: 'SOL' }, report);
  assert.throws(() => s.saveReport('bob', draft.id), /unavailable/);
  const id = s.saveReport('alice', draft.id);
  assert.equal(s.saveReport('alice', draft.id), id);
  s.edit('alice', { action: 'visible', value: true });
  s.edit('bob', { action: 'follow', target: 'alice', value: true });
  s.edit('alice', { action: 'share', id, value: true });
  assert.deepEqual(s.home('alice').items[0].analysis, report);
  assert(!s.profile('alice', 'bob').posts[0].analysis);
  assert(!s.home('bob').feed[0].analysis);
});
const coin = { coin: 'solana' };

test('TypeScript agent discovers services and requires explicit approval within its policy', async (t) => {
  const { state, config, payer } = await fixture(t);
  const settings = {
    origin: config.origin,
    cluster: 'devnet',
    rpcUrl: config.origin + '/rpc',
    signer: payer,
    recipient: config.payTo,
    maxMicroUSDC: 50000n,
  };
  const sdk = intelligence(settings);
  assert.equal((await sdk.services()).services.length, 4);
  const order = { service: 'investigations', coin: 'solana', key: recoveryKey() };
  assert.equal((await sdk.request(order)).status, 'quoted');
  assert.equal((await sdk.request(order, async () => false)).status, 'quoted');
  await assert.rejects(
    intelligence({ ...settings, maxMicroUSDC: 49999n }).request(order, async () => true),
    /terms/,
  );
  await assert.rejects(
    intelligence({ ...settings, recipient: payer.address }).request(order, async () => true),
    /terms/,
  );
  assert.equal(state.settles, 0);
  const result = await sdk.request(order, async (q) => q.amount === '50000' && q.coin === 'solana');
  assert.equal(result.status, 'delivered');
  assert.equal((await sdk.request(order)).id, result.id);
  assert.equal(state.settles, 1);
});

test('external buyer receives the frozen investigation once and can recover with the same capability', async (t) => {
  const { s, state, request, offer, sign, restart } = await fixture(t);
  const secret = key();
  const quote = await offer(secret);
  assert.deepEqual(await offer(secret), quote);
  const signature = await sign(quote);
  state.price = null;
  const results = await Promise.all([request(secret, signature), request(secret, signature)]);
  assert(
    results.every((r) => [200, 202].includes(r.status)),
    JSON.stringify(results),
  );
  restart();
  const response = await request(secret);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const { report, receipt } = response.body;
  assert.equal(receipt.amount, '50000');
  assert.equal(
    decodePaymentResponseHeader(response.headers.get('payment-response')).transaction,
    receipt.transaction,
  );
  assert.equal(receipt.reportHash, digest(JSON.stringify(report)));
  assert.equal(report.findings.downside.maxDrawdownPct, -25);
  assert.equal(report.findings.liquidity.turnoverToReserve, 3);
  assert(!JSON.stringify(report).includes('excluded'));
  assert.deepEqual((await request(secret, signature)).body, response.body);
  assert.equal(state.settles, 1);
  assert.equal((await request(key(), signature)).status, 409);
  assert.equal((await request(secret, null, { coin: 'bonk' })).status, 409);
  assert.deepEqual(
    s.many('SELECT event FROM service_ledger ORDER BY seq').map((e) => e.event),
    ['quoted', 'authorized', 'settled', 'delivered'],
  );
  const stored = JSON.stringify(s.one('SELECT * FROM service_orders'));
  assert(!stored.includes(secret) && !stored.includes(signature));
});

test('lost settlement response and finality delay never trigger a second debit', async (t) => {
  const { state, request, offer, sign, restart } = await fixture(t);
  const secret = key(),
    q = await offer(secret);
  state.lost = true;
  state.ready = false;
  const response = await request(secret, await sign(q));
  assert.equal(response.status, 202);
  assert(!response.body.report);
  restart();
  assert.equal((await request(secret)).status, 202);
  state.ready = true;
  assert.equal((await request(secret)).status, 200);
  assert.equal(state.settles, 1);
});

test('a signed offer cannot be substituted, inflated or reused on a different order', async (t) => {
  const { request, offer, sign, state } = await fixture(t);
  const a = key(),
    b = key(),
    q = await offer(a),
    q2 = await offer(b);
  const signature = await sign(q);
  const payload = JSON.parse(Buffer.from(signature, 'base64'));
  assert.equal(
    (await request(b, encodePaymentSignatureHeader({ ...payload, accepted: q2.accepts[0] }))).status,
    400,
  );
  const raised = structuredClone(q);
  raised.accepts[0].amount = '50001';
  assert.equal((await request(a, await sign(raised))).status, 409);
  assert.equal((await request(a, 'invalid')).status, 400);
  state.now += 91000;
  assert.equal((await request(a, signature)).status, 410);
  assert.equal(state.verified, 0);
  assert.equal(state.settles, 0);
});

test('a facilitator claim alone or an incorrect credit never releases a report', async (t) => {
  const { request, offer, sign, state, config } = await fixture(t);
  const secret = key();
  state.ready = false;
  const response = await request(secret, await sign(await offer(secret)));
  assert.equal(response.status, 202);
  state.ready = true;
  const hit = [...state.transactions.values()][0];
  hit.meta.postTokenBalances[1].uiTokenAmount.amount = '49999';
  assert.equal((await request(secret)).status, 202);
  hit.meta.postTokenBalances[1].uiTokenAmount.amount = '50000';
  hit.meta.err = { failed: true };
  assert.equal((await request(secret)).status, 202);
  hit.meta.err = null;
  const rpc = config.rpc;
  config.rpc = (m, p) => (m === 'getGenesisHash' ? 'other' : rpc(m, p));
  assert.equal((await request(secret)).status, 202);
  assert.equal(state.settles, 1);
});

test('rejects missing evidence, arbitrary fields and stale prices before any payment', async (t) => {
  const { request, state, context } = await fixture(t);
  assert.equal((await request(key(), null, { ...coin, payTo: 'custom' })).status, 400);
  assert.equal((await request('short')).status, 400);
  assert.equal((await request(key(), null, { coin: 'missing' })).status, 404);
  await assert.rejects(
    investigate('risk', coin, { ...context, clock: () => state.now + 301000 }),
    /Fresh observation/,
  );
  assert.equal(state.settles, 0);
});

test('Xenos requests the exact mint with no Pro credentials, enforces the data limit and keeps the receipt private', async (t) => {
  const { buyer, state, calls, sign, s } = await dataFixture(t);
  const { id } = await buyer.quote('alice', 'solana');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers, undefined);
  assert.equal(calls[0].options.redirect, 'error');
  await assert.rejects(buyer.prepare('bob', id), /unavailable/);
  const signed = await sign(id);
  assert.equal(state.settles, 0);
  const result = await buyer.purchase('alice', id, signed);
  assert.equal(result.state, 'delivered');
  assert.equal(result.receipt.amount, '5000');
  assert.deepEqual(Object.keys(calls[1].options.headers), ['PAYMENT-SIGNATURE']);
  assert.equal((await buyer.purchase('alice', id, signed)).state, 'delivered');
  assert.equal(state.settles, 1);
  const items = s.home('alice').items;
  assert.equal(items.length, 1);
  assert.equal(items[0].evidence.turnover, 2);
  s.edit('alice', { action: 'visible', value: true });
  assert.throws(() => s.edit('alice', { action: 'share', id: items[0].id, value: true }), /unavailable/);
  const another = await buyer.quote('alice', 'solana');
  await assert.rejects(sign(another.id), /limit/);
  state.now += 86400001;
  assert.equal(buyer.status('alice').remaining, 5000);
});
test('provider changes and revocation after preparing a payment prevent submission', async (t) => {
  const { buyer, req, sign, s, prefs, state, env } = await dataFixture(t);
  req.amount = '5001';
  await assert.rejects(buyer.quote('alice', 'solana'), /terms changed/);
  req.amount = '5000';
  env.SI_DATA_PURCHASES = '0';
  const preview = await buyer.quote('alice', 'solana');
  assert.equal(preview.enabled, false);
  await assert.rejects(sign(preview.id), /disabled/);
  env.SI_DATA_PURCHASES = '1';
  const { id } = await buyer.quote('alice', 'solana');
  const signed = await sign(id);
  s.edit('alice', { action: 'save', revision: 1, prefs: { ...prefs, researchCap: 0 } });
  await assert.rejects(buyer.purchase('alice', id, signed), /Permission changed/);
  assert.equal(state.settles, 0);
});
test('a finalized charge for an unusable response preserves the receipt without inventing evidence', async (t) => {
  const { buyer, sign, s, state } = await dataFixture(t);
  const { id } = await buyer.quote('alice', 'solana');
  state.wrongMint = true;
  const result = await buyer.purchase('alice', id, await sign(id));
  assert.equal(result.state, 'paid_missing_data');
  assert.equal(s.home('alice').items[0].evidence, null);
  assert.equal(buyer.status('alice').orders[0].state, 'paid_missing_data');
  assert.equal(state.settles, 1);
});

async function creators(t) {
  const f = await fixture(t);
  const creator = (await generateKeyPairSigner()).address;
  f.state.creator = creator;
  for (const [who, address] of [
    ['alice', creator],
    ['bob', f.payer.address],
  ]) {
    f.s.run('INSERT INTO accounts(handle,prefs,visible) VALUES(?,?,1)', who, JSON.stringify(defaults()));
    f.s.run('INSERT INTO wallets(owner,address) VALUES(?,?)', who, address);
  }
  const terms = {
    coin: 'solana',
    rule: 'drawdown',
    threshold: 20,
    amount: 25000,
    recipient: creator,
    network: f.config.network,
  };
  const sign = async (ready) => {
    const tx = getTransactionDecoder().decode(Buffer.from(ready.transaction, 'base64'));
    const paid = await partiallySignTransaction([f.payer.keyPair], tx);
    return Buffer.from(getTransactionEncoder().encode(paid)).toString('base64');
  };
  const sdk = intelligence({
    origin: f.config.origin,
    cluster: 'devnet',
    rpcUrl: f.config.rpcUrl,
    signer: f.payer,
    recipient: creator,
    maxMicroUSDC: 25000n,
  });
  return { f, creator, terms, sdk, sign, ...f.merchant };
}

test('Network publishes explicit rules, free reports stay private and withdrawal persists', async (t) => {
  const { f, market, checkout, creator, terms, sdk } = await creators(t);
  await assert.rejects(market.publish('alice', { ...terms, recipient: f.payer.address }), /payout/);
  await assert.rejects(market.publish('alice', { ...terms, threshold: NaN }), /Invalid/);
  const listing = await market.publish('alice', { ...terms, amount: 0 });
  const search = await sdk.networkServices('@alice');
  const demo = await promisify(execFile)(process.execPath, ['scripts/network-preview.mjs'], {
    windowsHide: true,
    env: { ...process.env, SI_API_ORIGIN: f.config.origin },
  });
  assert.equal(JSON.parse(demo.stdout).strategy.owner, 'alice');
  assert.equal(search.listings.length, 1);
  assert.ok(!JSON.stringify(search).includes(creator));
  assert.ok(!JSON.stringify(search).includes('privateKey'));
  assert.throws(() => market.withdraw('bob', listing.id), /unavailable/);
  assert.equal((await sdk.request({ service: listing.service, coin: 'solana', key: key() })).status, 'free');
  const item = await checkout.prepare('bob', listing.id);
  assert.equal(item.report.strategy.met, true);
  assert.equal(item.report.strategy.value, 25);
  assert.equal(f.s.home('bob').items[0].shared, false);
  assert.equal(f.s.profile('bob', 'alice').posts.length, 0);
  f.s.edit('alice', { action: 'visible', value: false });
  f.s.edit('alice', { action: 'visible', value: true });
  assert.equal((await sdk.networkServices()).listings.length, 0);
  await assert.rejects(checkout.prepare('bob', listing.id), /withdrawn/);
  assert.equal(f.state.settles, 0);
});

test('Time-limited delegated watches notify once per crossing, honor revocation and never spend', async (t) => {
  const { f, terms, market } = await creators(t);
  const paid = await market.publish('alice', terms);
  assert.throws(() => market.grant('bob', paid.id, 1), /free/);
  market.withdraw('alice', paid.id);
  const free = await market.publish('alice', { ...terms, amount: 0 });
  assert.throws(() => market.grant('bob', free.id, 999), /time-limited/);
  const grant = market.grant('bob', free.id, 1);
  assert.throws(() => market.grant('bob', free.id, 1), /Already/);
  assert.throws(() => market.revoke('alice', grant.id), /unavailable/);
  await Promise.all([market.scan(), market.scan()]);
  f.state.now += 60000;
  await market.scan();
  assert.equal(f.s.home('bob').items.length, 1);
  assert.equal(f.s.home('bob').items[0].attention, true);
  f.state.history = Array(12).fill(100);
  f.state.now += 60000;
  await market.scan();
  f.state.history = null;
  f.state.now += 60000;
  await market.scan();
  assert.equal(f.s.home('bob').items.length, 2);
  market.revoke('bob', grant.id);
  assert.equal(market.dashboard('bob').watches.length, 0);
  market.grant('bob', free.id, 1);
  f.state.now += 3600000;
  await market.scan();
  assert.equal(f.s.home('bob').items.length, 2);
  assert.equal(market.dashboard('bob').watches.length, 0);
  market.grant('bob', free.id, 24);
  f.s.edit('bob', { action: 'save', revision: 1, prefs: { ...defaults(), investigate: false } });
  assert.equal(market.dashboard('bob').watches.length, 0);
  assert.equal(f.state.settles, 0);
});

test('Preview listings cannot start charging after the sales network changes', async (t) => {
  const { f, terms } = await creators(t);
  const off = economyApi({ space: f.s, config: null, ...f.context });
  const listing = await off.market.publish('alice', { ...terms, network: null });
  assert.equal(listing.available, false);
  assert.equal(f.merchant.market.browse().listings[0].available, false);
  assert.equal((await f.request(key(), null, { coin: terms.coin }, listing.service)).status, 503);
  assert.equal(f.state.settles, 0);
});

test('A frozen recipient USDC account prevents publication and new quotes', async (t) => {
  const { f, market, terms } = await creators(t);
  f.state.frozen = true;
  await assert.rejects(market.publish('alice', terms), /USDC token account/);
  f.state.frozen = false;
  const listing = await market.publish('alice', terms);
  f.state.frozen = true;
  assert.equal((await f.request(key(), null, { coin: terms.coin }, listing.service)).status, 409);
  assert.equal(f.state.settles, 0);
});

test('Agent SDK pays the verified creator directly and recovers after withdrawal', async (t) => {
  const { f, market, creator, terms, sdk } = await creators(t);
  const listing = await market.publish('alice', terms);
  const order = { service: listing.service, coin: 'solana', key: key() };
  assert.equal((await sdk.request(order)).review.payTo, creator);
  const result = await sdk.request(order, async (r) => r.amount === '25000');
  assert.equal(result.status, 'delivered');
  assert.equal(result.receipt.payTo, creator);
  assert.notEqual(result.receipt.payTo, f.config.payTo);
  assert.equal(result.report.strategy.owner, 'alice');
  const panel = market.dashboard('alice');
  assert.equal(panel.totals[0].amount, '25000');
  assert.equal(panel.history[0].signature, result.receipt.transaction);
  assert.equal(market.dashboard('bob').totals.length, 0);
  assert.ok(!JSON.stringify(panel).includes(f.payer.address));
  market.withdraw('alice', listing.id);
  assert.equal((await sdk.request(order)).id, result.id);
  assert.equal(f.state.settles, 1);
});

test('Workspace x402 approval, deferred finality and restart produce one private purchase and sale', async (t) => {
  const { f, market, checkout, terms, sign } = await creators(t);
  const listing = await market.publish('alice', terms);
  const ready = await checkout.prepare('bob', listing.id);
  assert.equal(ready.chain, 'solana:devnet');
  const proof = await sign(ready);
  await assert.rejects(checkout.resolve('alice', ready.id, proof), /unavailable/);
  f.state.ready = false;
  assert.equal((await checkout.resolve('bob', ready.id, proof)).state, 'settlement_pending');
  await assert.rejects(checkout.prepare('bob', listing.id), /pending/);
  assert.equal(market.dashboard('alice').totals.length, 0);
  assert.equal(market.dashboard('bob').pending.length, 1);
  assert.equal(f.s.home('bob').items.length, 0);
  f.s.run("DELETE FROM wallets WHERE owner='alice'");
  assert.equal(market.browse().listings.length, 0);
  f.restart();
  f.state.ready = true;
  const recover = () => f.merchant.checkout.resolve('bob', ready.id);
  await Promise.all([recover(), recover()]);
  assert.equal((await recover()).state, 'delivered');
  assert.equal(market.dashboard('alice').totals[0].sales, 1);
  assert.equal(f.s.home('bob').items.length, 1);
  assert.equal(f.s.home('bob').items[0].kind, 'strategy');
  assert.equal(f.s.home('bob').items[0].microUSDC, 25000);
  assert.equal(f.state.settles, 1);
});

test('Revoking the creator listing during verification cancels a signed order', async (t) => {
  const { f, market, checkout, terms, sign } = await creators(t);
  const listing = await market.publish('alice', terms);
  const ready = await checkout.prepare('bob', listing.id);
  const proof = await sign(ready);
  const verify = f.config.client.verify;
  f.config.client.verify = async (...args) => {
    const result = await verify(...args);
    market.withdraw('alice', listing.id);
    return result;
  };
  await assert.rejects(checkout.resolve('bob', ready.id, proof), /withdrawn/);
  assert.equal(f.state.verified, 1);
  assert.equal(f.state.settles, 0);
});
