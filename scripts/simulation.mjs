import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import {
  generateKeyPairSigner,
  getTransactionDecoder,
  getTransactionEncoder,
  signTransaction,
  partiallySignTransaction,
} from '@solana/kit';
import { TOKEN_PROGRAM_ADDRESS } from '@x402/svm';
import { ExactSvmScheme } from '@x402/svm/exact/client';
import { x402Client } from '@x402/core/client';
import {
  decodePaymentRequiredHeader,
  encodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  decodePaymentSignatureHeader,
  encodePaymentResponseHeader,
} from '@x402/core/http';
import bs58 from 'bs58';
import { createSpace } from '../server/space.mjs';
import { networks, inspectPayment, tokenAccount } from '../server/economy/solana.mjs';
import { economyApi } from '../server/economy/seller.mjs';
import { dataBuyer } from '../server/economy/buyer.mjs';
import { defaults } from '../src/preferences.js';
import { SOL, USDC } from '../server/trades.mjs';
const TOKEN = TOKEN_PROGRAM_ADDRESS;
const SYSTEM = '11111111111111111111111111111111';
const coin = { coin: 'solana' };
const asset = {
  id: 'solana',
  symbol: 'SOL',
  price: 100,
  liquidityUsd: 100,
  volume24h: 300,
  privateKey: 'excluded',
  sparkline: [100, 120, 101, 90, 96, 92, 100, 103, 109, 105, 108, 112],
};

// Exercise real v2 headers, Ed25519 signatures and the Solana transaction codec.
// No external RPC or facilitator is contacted. All keypairs are ephemeral.
export async function fixture(t, chain = networks.devnet) {
  const s = createSpace(':memory:');
  const payer = await generateKeyPairSigner(),
    sponsor = await generateKeyPairSigner(),
    payee = await generateKeyPairSigner();
  const { network, asset: mint } = chain;
  const state = {
    now: Date.now(),
    settles: 0,
    verified: 0,
    transactions: new Map(),
    ready: true,
    price: 100,
  };
  const context = {
    clock: () => state.now,
    snapshot: async () => ({
      assets: [
        {
          ...asset,
          sparkline: state.history ?? asset.sparkline,
          price: state.price,
          observedAt: new Date(state.now).toISOString(),
        },
      ],
    }),
  };
  const config = {
    ...chain,
    payTo: payee.address,
    client: {
      getSupported: async () => ({
        kinds: [
          {
            x402Version: 2,
            network,
            scheme: 'exact',
            extra: { feePayer: sponsor.address, transactionVersions: [0] },
          },
        ],
      }),
      async verify(payload, req) {
        state.verified++;
        const checked = await inspectPayment(payload, { accepts: [req], resource: payload.resource });
        return { isValid: true, payer: checked.payer };
      },
      async settle(payload, req) {
        state.settles++;
        const signed = getTransactionDecoder().decode(Buffer.from(payload.payload.transaction, 'base64'));
        const tx = await signTransaction([sponsor.keyPair], signed);
        const signature = bs58.encode(tx.signatures[sponsor.address]);
        const proof = await inspectPayment(
          payload,
          { accepts: [req], resource: payload.resource },
          { randomMemo: !req.extra.memo },
        );
        const balance = (accountIndex, owner, amount) => ({
          accountIndex,
          owner,
          mint,
          uiTokenAmount: { decimals: 6, amount: String(amount) },
        });
        const balances = (paid) => [
          balance(proof.source, proof.payer, 5000000 - paid),
          balance(proof.destination, req.payTo, paid),
        ];
        state.transactions.set(signature, {
          memo: proof.memo,
          slot: 4001,
          transaction: [Buffer.from(getTransactionEncoder().encode(tx)).toString('base64'), 'base64'],
          meta: { err: null, preTokenBalances: balances(0), postTokenBalances: balances(Number(req.amount)) },
        });
        if (state.lost) throw Error('Lost settlement response');
        return { network, success: true, transaction: signature, payer: proof.payer };
      },
    },
    async rpc(method, params) {
      if (method === 'getGenesisHash') return network.split(':')[1];
      if (method === 'getAccountInfo') {
        for (const address of [payee.address, state.creator].filter(Boolean)) {
          if (params[0] !== (await tokenAccount(address, mint))) continue;
          const data = Buffer.alloc(165);
          data.set(bs58.decode(mint));
          data.set(bs58.decode(address), 32);
          data[108] = state.frozen ? 2 : 1;
          return { value: { owner: TOKEN_PROGRAM_ADDRESS, data: [data.toString('base64'), 'base64'] } };
        }
        return { value: null };
      }
      if (method === 'getSignaturesForAddress')
        return [...state.transactions].map(([signature, v]) => ({
          signature,
          memo: '[67] ' + v.memo,
          err: null,
        }));
      if (method === 'getTransaction' && state.ready && params[1].commitment === 'finalized')
        return state.transactions.get(params[0]);
      return null;
    },
  };
  const restart = () => economyApi({ space: s, config, ...context, throttle: () => {} });
  let merchant = restart();
  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const read = async (req) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return Buffer.concat(chunks).toString();
  };
  const server = createServer(async (req, res) => {
    if (req.url === '/rpc') {
      const { id, method } = JSON.parse(await read(req));
      const data = Buffer.alloc(82);
      data[44] = 6;
      data[45] = 1;
      const value =
        method === 'getAccountInfo'
          ? {
              data: [data.toString('base64'), 'base64'],
              owner: TOKEN_PROGRAM_ADDRESS,
              lamports: 1,
              space: 82,
              rentEpoch: 0,
              executable: false,
            }
          : { blockhash: bs58.encode(randomBytes(32)), lastValidBlockHeight: 1500 };
      return send(res, 200, { id, jsonrpc: '2.0', result: { context: { slot: 4000 }, value } });
    }
    if (state.terminal) return state.terminal(req, res, new URL(req.url, config.origin), send, read);
    await merchant.handle(req, res, new URL(req.url, config.origin), send, read);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    s.db.close();
  });
  config.origin = 'http://127.0.0.1:' + server.address().port;
  config.rpcUrl = config.origin + '/rpc';
  const buyer = new x402Client().register(
    network,
    new ExactSvmScheme(payer, { rpcUrl: config.origin + '/rpc', transactionVersions: [0] }),
  );
  const request = async (secret, signature, body = coin, service = 'investigations') => {
    const response = await fetch(config.origin + '/api/x402/v1/' + service, {
      method: 'POST',
      headers: { 'Idempotency-Key': secret, ...(signature ? { 'PAYMENT-SIGNATURE': signature } : {}) },
      body: JSON.stringify(body),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  async function offer(secret) {
    const res = await request(secret);
    assert.equal(res.status, 402);
    return decodePaymentRequiredHeader(res.headers.get('payment-required'));
  }
  const sign = async (quote) => encodePaymentSignatureHeader(await buyer.createPaymentPayload(quote));
  return {
    s,
    state,
    context,
    config,
    request,
    offer,
    sign,
    payer,
    sponsor,
    get merchant() {
      return merchant;
    },
    restart() {
      merchant = restart();
    },
  };
}
export async function dataFixture(t, workspace = true) {
  const { s, state, config, context, payer, sponsor } = await fixture(t, networks.mainnet);
  const recipient = config.payTo;
  const env = { SI_SOLANA_RPC: config.origin + '/rpc', SI_DATA_PURCHASES: '1', SI_CG_X402_PAY_TO: recipient };
  const prefs = { ...defaults(), researchCap: 5000 };
  if (workspace) s.run('INSERT INTO accounts(handle,prefs) VALUES(?,?)', 'alice', JSON.stringify(prefs));
  if (workspace) s.run('INSERT INTO wallets(owner,address) VALUES(?,?)', 'alice', payer.address);
  const req = {
    ...networks.mainnet,
    scheme: 'exact',
    payTo: recipient,
    amount: '5000',
    maxTimeoutSeconds: 60,
    extra: { feePayer: sponsor.address },
  };
  const mint = 'So11111111111111111111111111111111111111112';
  const calls = [];
  const transport = async (url, options) => {
    calls.push({ url, options });
    if (!options.headers) {
      return new Response(null, {
        status: 402,
        headers: {
          'payment-required': encodePaymentRequiredHeader({
            x402Version: 2,
            resource: { url, mimeType: 'application/json' },
            accepts: [{ scheme: 'exact', network: 'eip155:8453' }, req],
          }),
        },
      });
    }
    const payment = decodePaymentSignatureHeader(options.headers['PAYMENT-SIGNATURE']);
    const claim = await config.client.settle(payment, req);
    const data = {
      id: 'solana_' + mint,
      attributes: {
        address: state.wrongMint ? 'wrong' : mint,
        price_usd: state.dataPrice ?? '99',
        total_reserve_in_usd: '10000',
        volume_usd: { h24: '20000' },
      },
    };
    return Response.json({ data }, { headers: { 'payment-response': encodePaymentResponseHeader(claim) } });
  };
  const buyer = dataBuyer({ space: s, ...context, env, rpc: config.rpc, transport });
  async function sign(id) {
    const { transaction } = await buyer.prepare('alice', id);
    const tx = getTransactionDecoder().decode(Buffer.from(transaction, 'base64'));
    const signed = await partiallySignTransaction([payer.keyPair], tx);
    return Buffer.from(getTransactionEncoder().encode(signed)).toString('base64');
  }
  return { config, context, payer, transport, buyer, state, req, calls, sign, s, prefs, env };
}
export async function swapProvider(owner, sell = false) {
  const inputMint = sell ? SOL : USDC,
    outputMint = sell ? USDC : SOL;
  const [source, dest] = await Promise.all([inputMint, outputMint].map((m) => tokenAccount(owner, m)));
  const [input, output] = sell ? [200000000, 10000000] : [10000000, 200000000];
  const keys = [
    owner,
    source,
    dest,
    inputMint,
    outputMint,
    TOKEN,
    TOKEN,
    'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
    'D8cy77BBepLMngZx6ZukaTff5hCt1HrWyKk3Hnd9oitf',
    'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
  ];
  const data = Buffer.alloc(40);
  data.write('bb64facc31c4af14', 'hex');
  data.writeBigUInt64LE(BigInt(input), 8);
  data.writeBigUInt64LE(BigInt(output), 16);
  data.writeUInt16LE(50, 24);
  data.writeUInt32LE(1, 30);
  const route = {
    inputMint,
    outputMint,
    swapMode: 'ExactIn',
    inAmount: String(input),
    outAmount: String(output),
    otherAmountThreshold: String(output * 0.995),
    priceImpactPct: '-0.0005',
    slippageBps: 50,
    routePlan: [{ swapInfo: { label: 'Test' } }],
    swapInstruction: {
      programId: keys[7],
      accounts: keys.map((pubkey, i) => ({ pubkey, isSigner: i === 0, isWritable: i === 1 || i === 2 })),
      data: data.toString('base64'),
    },
  };
  const state = {
    sends: 0,
    env: { SI_JUPITER_EXECUTION: '1' },
    route,
    visible: false,
    genesis: networks.mainnet.network.slice(7),
  };
  const request = async (url) => {
    const u = new URL(url);
    assert.equal(u.searchParams.get('amount'), String(input));
    assert.equal(u.searchParams.get('taker'), u.pathname.endsWith('/build') ? owner : null);
    state.url = url;
    return Response.json(route);
  };
  const wallet = (lamports) => ({ owner: SYSTEM, lamports });
  function account(value) {
    const bytes = Buffer.alloc(165);
    bytes.set(bs58.decode(USDC));
    bytes.set(bs58.decode(owner), 32);
    bytes[108] = 1;
    bytes.writeBigUInt64LE(BigInt(value), 64);
    return { data: [bytes.toString('base64'), 'base64'], owner: TOKEN };
  }
  const token = (amount) => [{ owner, mint: USDC, uiTokenAmount: { decimals: 6, amount: String(amount) } }];
  const pre = 1000000000,
    fee = 19000,
    post = pre - fee + (sell ? -input : output);
  const stable = 30000000,
    after = stable + (sell ? output : -input);
  async function rpc(method, params) {
    switch (method) {
      case 'getGenesisHash':
        return state.genesis;
      case 'getLatestBlockhash':
        return { value: { blockhash: SYSTEM, lastValidBlockHeight: 150 } };
      case 'getTokenAccountsByOwner':
        return {
          context: { slot: 1 },
          value: params[1].programId === TOKEN ? [{
            pubkey: await tokenAccount(owner, USDC),
            account: { owner: TOKEN, data: { parsed: { info: {
              owner, mint: USDC, state: 'initialized', tokenAmount: {amount:String(stable),decimals:6},
            } } } },
          }] : [],
        };
      case 'getMultipleAccounts':
        return {
          context: { slot: 1 },
          value: [wallet(pre), ...(sell ? [null, account(stable)] : [account(stable), null])],
        };
      case 'getFeeForMessage':
        return { value: fee };
      case 'simulateTransaction':
        assert.equal(params[1].sigVerify, false);
        return {
          value: {
            err: null,
            accounts: [
              wallet(post + (state.extra ?? 0)),
              ...(sell ? [null, account(after)] : [account(after), null]),
            ],
          },
        };
      case 'getBlockHeight':
        return state.height ?? 130;
      case 'getSignatureStatuses':
        return { value: [null] };
      case 'sendTransaction':
        state.sends++;
        state.signed = params[0];
        if (state.timeout) throw Error('lost response');
        return bs58.encode(Buffer.from(state.signed, 'base64').subarray(1, 65));
      case 'getTransaction':
        assert.equal(params[1].commitment, 'finalized');
        return state.visible
          ? {
              slot: 22,
              blockTime: Math.floor(Date.now() / 1000),
              transaction: [state.signed, 'base64'],
              meta: {
                fee,
                err: state.failed ?? null,
                preBalances: [pre],
                postBalances: [post],
                preTokenBalances: token(stable),
                postTokenBalances: token(after + (state.drift ?? 0)),
              },
            }
          : null;
      default:
        throw Error(method);
    }
  }
  return { rpc, request, env: state.env, state };
}
