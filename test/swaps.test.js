import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateKeyPairSigner,
  getTransactionDecoder,
  getTransactionEncoder,
  signTransaction,
} from '@solana/kit';
import { createSpace } from '../server/space.mjs';
import { review, SOL, initTrading } from '../server/trades.mjs';
import { nativeSwaps } from '../server/swaps.mjs';
import { defaults } from '../src/preferences.js';

import { swapProvider } from '../scripts/simulation.mjs';
async function fixture(t, sell = false) {
  const s = createSpace(':memory:');
  initTrading(s);
  t.after(() => s.db.close());
  const signer = await generateKeyPairSigner(),
    owner = signer.address;
  s.run("INSERT INTO accounts(handle,prefs) VALUES('alice',?)", JSON.stringify(defaults()));
  s.run("INSERT INTO wallets(owner,address) VALUES('alice',?)", owner);
  const asset = {
    id: 'solana',
    symbol: 'SOL',
    price: 50,
    observedAt: new Date().toISOString(),
    tokenAddress: SOL,
  };
  const q = await review(
    s,
    'alice',
    { amount: '10', side: sell ? 'sell' : 'buy', coin: asset.id },
    async () => ({ assets: [asset] }),
  );
  const { rpc, request, state } = await swapProvider(owner, sell);
  const swaps = nativeSwaps({ space: s, env: state.env, request, rpc });
  const prepare = async () => {
    const prepared = await swaps.quote('alice', q.id, true);
    const tx = getTransactionDecoder().decode(Buffer.from(prepared.wire, 'base64'));
    const signed = Buffer.from(
      getTransactionEncoder().encode(await signTransaction([signer.keyPair], tx)),
    ).toString('base64');
    return { prepared, signed, submit: () => swaps.submit('alice', prepared.id, signed) };
  };
  return { s, q, swaps, prepare, state };
}

for (const sell of [false, true])
  test(
    'Native Jupiter ' + (sell ? 'sell' : 'buy') + ' signs only the simulated message and reconciles once',
    async (t) => {
      const { s, q, swaps, prepare, state } = await fixture(t, sell);
      const preview = await swaps.quote('alice', q.id);
      assert.equal(preview.input, sell ? '0.2' : '10');
      assert.equal(preview.impact, -0.05);
      assert.equal(preview.wire, undefined);
      assert.ok(!state.url.includes(q.wallet));
      const { prepared, submit } = await prepare();
      assert.equal(prepared.simulated, sell ? '10' : '0.2');
      state.timeout = true;
      assert.equal((await submit()).state, 'pending');
      assert.equal((await submit()).state, 'pending');
      assert.equal(swaps.status('bob').length, 0);
      await assert.rejects(swaps.recover('bob', prepared.id), /unavailable/);
      state.visible = true;
      state.drift = sell ? -50001 : 1;
      await assert.rejects(swaps.recover('alice', prepared.id), /balances/);
      state.drift = 0;
      const results = await Promise.all([submit(), submit()]);
      assert.equal(results[0].state, 'finalized');
      assert.equal(results[0].ref, results[1].ref);
      assert.equal(state.sends, 1);
      assert.equal(swaps.status('alice').length, 0);
      const home = s.home('alice');
      assert.equal(home.items.length, 1);
      assert.equal(home.items[0].shared, false);
      assert.equal(home.items[0].quantity, 0.2);
      assert.equal(home.items[0].feeLamports, 19000);
      assert.equal(home.cents, 1000000);
    },
  );

test('Unexpected router, price, signature, message, scope and expiry fail before broadcast', async (t) => {
  const { s, q, swaps, prepare, state } = await fixture(t);
  state.env.SI_JUPITER_EXECUTION = '0';
  await assert.rejects(prepare(), /disabled/);
  state.env.SI_JUPITER_EXECUTION = '1';
  state.route.tipInstruction = {};
  await assert.rejects(prepare(), /Unsupported/);
  delete state.route.tipInstruction;
  state.route.priceImpact = -4;
  await assert.rejects(prepare(), /safety limit/);
  delete state.route.priceImpact;
  state.extra = -2000000;
  await assert.rejects(prepare(), /wallet changes/);
  state.extra = 0;
  const { prepared, signed, submit } = await prepare();
  const bytes = Buffer.from(signed, 'base64');
  bytes[5] ^= 1;
  await assert.rejects(swaps.submit('alice', prepared.id, bytes.toString('base64')), /signature/);
  bytes[90] ^= 1;
  await assert.rejects(swaps.submit('alice', prepared.id, bytes.toString('base64')), /modified/);
  state.height = 151;
  await assert.rejects(submit(), /expired/);
  state.height = 130;
  state.genesis = 'wrong';
  await assert.rejects(submit(), /mainnet/);
  s.run('DELETE FROM wallets');
  await assert.rejects(submit(), /Wallet changed/);
  s.run("INSERT INTO accounts(handle,prefs) VALUES('bob',?)", JSON.stringify(defaults()));
  await assert.rejects(swaps.quote('bob', q.id), /expired/);
  assert.equal(state.sends, 0);
});

test('Fresh simulations replace previous approvals and failed swaps never become receipts', async (t) => {
  const { s, prepare, state } = await fixture(t);
  const first = await prepare();
  const second = await prepare();
  await assert.rejects(first.submit(), /unavailable/);
  state.visible = true;
  state.failed = { InstructionError: [3, 1] };
  assert.equal((await second.submit()).state, 'failed');
  assert.equal(s.home('alice').items.length, 0);
  assert.equal(state.sends, 1);
});

test('Missing history after expiration stays recoverable without broadcasting again', async (t) => {
  const { prepare, state } = await fixture(t);
  const { submit } = await prepare();
  assert.equal((await submit()).state, 'pending');
  state.height = 155;
  assert.equal((await submit()).state, 'unresolved');
  state.visible = true;
  assert.equal((await submit()).state, 'finalized');
  assert.equal(state.sends, 1);
});

test('Two concurrent signed submissions reserve one broadcast', async (t) => {
  const { prepare, state } = await fixture(t);
  const { submit } = await prepare();
  const results = await Promise.allSettled([submit(), submit()]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(state.sends, 1);
});

test('A reduced trading cap blocks a prepared swap before broadcast', async (t) => {
  const { s, prepare, state } = await fixture(t);
  const { submit } = await prepare();
  s.run("UPDATE accounts SET prefs=? WHERE handle='alice'", JSON.stringify({ ...defaults(), tradeCap: 100 }));
  await assert.rejects(submit(), /per-trade limit/);
  assert.equal(state.sends, 0);
});
