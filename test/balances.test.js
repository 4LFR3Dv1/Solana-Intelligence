import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSigner } from '@solana/kit';
import { balances } from '../server/balances.mjs';
import { networks, tokenAccount } from '../server/economy/solana.mjs';
import { swapProvider } from '../scripts/simulation.mjs';
import { USDC, USDT, review, confirm, initTrading } from '../server/trades.mjs';
import { createSpace } from '../server/space.mjs';
import { defaults } from '../src/preferences.js';
import { jupiterQuote } from '../server/jupiter.mjs';
import { TOKEN_PROGRAM_ADDRESS } from '@x402/svm';
import bs58 from 'bs58';

test('Read-only mainnet snapshot distinguishes missing USDC from funded USDT and reserves rent', async () => {
  const { address } = await generateKeyPairSigner();
  const bytes = Buffer.alloc(165);
  bytes.set(bs58.decode(USDT));
  bytes.set(bs58.decode(address), 32);
  bytes[108] = 1;
  bytes.writeBigUInt64LE(4530000n, 64);
  const rpc = async (method, args) => {
    if (method === 'getGenesisHash') return networks.mainnet.network.slice(7);
    if (method === 'getMinimumBalanceForRentExemption') {
      assert.equal(args[0], 165);
      return 2039280;
    }
    assert.equal(method, 'getMultipleAccounts');
    assert.deepEqual(args[0], [
      address,
      await tokenAccount(address, USDC),
      await tokenAccount(address, USDT),
    ]);
    return {
      context: { slot: 99 },
      value: [
        { owner: '11111111111111111111111111111111', lamports: 1040000 },
        null,
        { owner: TOKEN_PROGRAM_ADDRESS, data: [bytes.toString('base64'), 'base64'] },
      ],
    };
  };
  const data = await balances(address, rpc);
  assert.deepEqual(
    [data.usdt, data.usdc, data.sol, data.rent, data.hasUsdc],
    ['4.53', '0', '0.00104', 2039280, false],
  );
  bytes[108] = 2;
  await assert.rejects(balances(address, rpc), /Invalid or delegated/);
  await assert.rejects(
    balances(address, async () => networks.devnet.network.slice(7)),
    /mainnet/,
  );
});
test('A linked wallet with USDC needs no account reserve', async () => {
  const { address } = await generateKeyPairSigner();
  const { rpc } = await swapProvider(address);
  const result = await balances(address, rpc);
  assert.equal(result.usdc, '30');
  assert.equal(result.rent, 0);
});
test('USDT conversion preserves the exact input even when its USD price moves', async (t) => {
  const s = createSpace(':memory:');
  initTrading(s);
  t.after(() => s.db.close());
  const { address } = await generateKeyPairSigner();
  s.run(
    "INSERT INTO accounts(handle,prefs) VALUES('alice',?)",
    JSON.stringify({ ...defaults(), tradeCap: 100 }),
  );
  s.run("INSERT INTO wallets(owner,address) VALUES('alice',?)", address);
  const market = async () => ({
    assets: [
      {
        id: 'tether',
        symbol: 'USDT',
        price: 0.999,
        observedAt: new Date().toISOString(),
        tokenAddress: USDT,
      },
    ],
  });
  const q = await review(s, 'alice', { coin: 'tether', amount: '4.53', side: 'sell' }, market);
  assert.equal(q.exactInput, '4530000');
  const mint = Buffer.alloc(82);
  mint[44] = 6;
  mint[45] = 1;
  const rpc = async () => ({ value: { owner: TOKEN_PROGRAM_ADDRESS, data: [mint.toString('base64')] } });
  const request = async (url) => {
    const p = new URL(url).searchParams;
    assert.equal(p.get('amount'), '4530000');
    assert.equal(p.get('inputMint'), USDT);
    assert.equal(p.get('outputMint'), USDC);
    assert.equal(p.has('taker'), false);
    return Response.json({
      inputMint: USDT,
      outputMint: USDC,
      inAmount: '4530000',
      outAmount: '4525000',
      otherAmountThreshold: '4510000',
      swapMode: 'ExactIn',
      slippageBps: 50,
      priceImpact: 0,
      routePlan: [{ swapInfo: { label: 'quote' } }],
    });
  };
  assert.equal((await jupiterQuote(q, { env: {}, rpc, request })).summary.output, '4.525');
  assert.throws(() => confirm(s, 'alice', q.id, 'paper'), /Conversion/);
  assert.throws(() => confirm(s, 'alice', q.id, 'jupiter'), /per-trade limit/);
});
