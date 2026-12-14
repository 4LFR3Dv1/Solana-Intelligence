import { randomUUID } from 'node:crypto';
import { createNoopSigner, isAddress } from '@solana/kit';
import {
  decodePaymentRequiredHeader,
  encodePaymentSignatureHeader,
  decodePaymentResponseHeader,
} from '@x402/core/http';
import { ExactSvmScheme } from '@x402/svm/exact/client';
import { check } from '../space.mjs';
import { networks, inspectPayment, solanaRpc, reconcilePayment, validSignature } from './solana.mjs';

const base = 'https://pro-api.coingecko.com/api/v3/x402/onchain/networks/solana/tokens/';
const native = 'So11111111111111111111111111111111111111112';
const day = 86400000;
const cost = 5000; // micro-USDC
const enabled = (env) => env.SI_DATA_PURCHASES === '1' && !!env.SI_CG_X402_PAY_TO;

export function selectTokenOffer(required, url, recipient) {
  const entry = required?.accepts?.find?.(
    (r) => r.network === networks.mainnet.network && r.scheme === 'exact',
  );
  check(
    required?.x402Version === 2 &&
      required.resource?.url === url &&
      entry?.asset === networks.mainnet.asset &&
      entry.amount === String(cost) &&
      typeof entry.payTo === 'string' &&
      isAddress(entry.payTo) &&
      (!recipient || entry.payTo === recipient) &&
      typeof entry.extra?.feePayer === 'string' &&
      isAddress(entry.extra.feePayer) &&
      Object.keys(entry.extra).every((k) => k === 'feePayer') &&
      Number.isSafeInteger(entry.maxTimeoutSeconds) &&
      entry.maxTimeoutSeconds > 0,
    'CoinGecko payment terms changed. No payment was requested.',
    409,
  );
  return { x402Version: 2, resource: required.resource, accepts: [entry] };
}

// This adapter never uses the subscription client, carries API keys or accepts a user URL.
export async function getTokenOffer(mint, recipient, transport = fetch) {
  check(typeof mint === 'string' && isAddress(mint), 'No verified Solana mint is available', 409);
  const url = base + mint;
  const r = await transport(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  await r.body?.cancel();
  check(r.status === 402 && r.headers.has('payment-required'), 'CoinGecko pricing unavailable', 503);
  return selectTokenOffer(decodePaymentRequiredHeader(r.headers.get('payment-required')), url, recipient);
}
function extractEvidence(body, mint) {
  const a = body?.data?.attributes;
  const number = (value) =>
    value != null && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0
      ? Number(value)
      : null;
  if (a?.address !== mint || body.data.id !== 'solana_' + mint) return null;
  const price = number(a.price_usd),
    volume = number(a.volume_usd?.h24),
    reserves = number(a.total_reserve_in_usd);
  if (!price || (volume === null && reserves === null)) return null;
  return { price, volume, reserves, turnover: reserves && volume != null ? volume / reserves : null };
}

export function dataBuyer({
  space: s,
  snapshot,
  liquidityOf,
  env = process.env,
  transport = fetch,
  clock = Date.now,
  rpc = solanaRpc(env.SI_SOLANA_RPC || 'https://api.mainnet-beta.solana.com'),
}) {
  s.db.exec(`CREATE TABLE IF NOT EXISTS data_orders(
    id TEXT PRIMARY KEY,owner TEXT NOT NULL,coin TEXT NOT NULL,symbol TEXT NOT NULL,mint TEXT NOT NULL,
    created INTEGER NOT NULL, expires INTEGER NOT NULL, revision INTEGER NOT NULL, offer TEXT NOT NULL,
    amount INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('quoted','prepared','pending','paid_missing_data','delivered')),
    proof TEXT, message_hash TEXT UNIQUE, submitted INTEGER, signature TEXT UNIQUE, evidence TEXT, receipt TEXT);
    CREATE INDEX IF NOT EXISTS data_usage ON data_orders(owner,submitted);
  `);
  function get(owner, id) {
    const row = s.one('SELECT * FROM data_orders WHERE id=? AND owner=?', id, owner);
    check(row, 'Purchase unavailable', 404);
    return { ...row, offer: JSON.parse(row.offer), proof: JSON.parse(row.proof) };
  }
  const wallet = (owner) => s.one('SELECT address FROM wallets WHERE owner=?', owner)?.address;
  function budget(owner) {
    const cap = s.account(owner).prefs.researchCap ?? 0;
    const used = s.one(
      `SELECT coalesce(sum(amount),0) AS total FROM data_orders
      WHERE owner=? AND (submitted>=? OR state='pending')`,
      owner,
      clock() - day,
    ).total;
    return { cap, used, remaining: Math.max(0, cap - used) };
  }
  function authorize(row) {
    const account = s.account(row.owner),
      address = wallet(row.owner);
    check(enabled(env), 'Data purchases disabled', 403);
    check(
      account.prefs.investigate && row.revision === account.revision,
      'Permission changed. Request a new offer.',
      403,
    );
    check(address && (!row.proof || address === row.proof.payer), 'Verify the same wallet first', 403);
    check(clock() < row.expires, 'Offer expired. Request a new one.', 410);
    check(budget(row.owner).remaining >= row.amount, 'Data purchase limit reached', 403);
    selectTokenOffer(row.offer, base + row.mint, env.SI_CG_X402_PAY_TO);
    return address;
  }
  async function quote(owner, coin) {
    const profile = s.account(owner);
    check(profile.prefs.investigate, 'Investigations disabled', 403);
    const a = (await snapshot()).assets.find((a) => a.id === coin);
    check(a, 'Unknown asset', 404);
    const mint = a.id === 'solana' ? native : (a.tokenAddress ?? (await liquidityOf(a.id))?.address);
    const offer = await getTokenOffer(mint, env.SI_CG_X402_PAY_TO, transport);
    const req = offer.accepts[0],
      id = randomUUID(),
      now = clock(),
      expires = now + 1000 * Math.min(90, req.maxTimeoutSeconds);
    check(profile.revision === s.account(owner).revision, 'Settings changed', 409);
    s.run("DELETE FROM data_orders WHERE owner=? AND state IN ('quoted','prepared')", owner);
    s.run(
      `INSERT INTO data_orders(id,owner,coin,symbol,mint,created,expires,revision,offer,amount,state)
      VALUES(?,?,?,?,?,?,?,?,?,?,'quoted')`,
      id,
      owner,
      a.id,
      a.symbol,
      mint,
      now,
      expires,
      profile.revision,
      JSON.stringify(offer),
      cost,
    );
    return {
      id,
      coin,
      mint,
      symbol: a.symbol,
      expires,
      recipient: req.payTo,
      amount: cost,
      network: req.network,
      enabled: enabled(env),
      ...budget(owner),
    };
  }
  async function prepare(owner, id) {
    const row = get(owner, id),
      address = authorize(row);
    check(row.state === 'quoted', 'Request a new offer', 409);
    const client = new ExactSvmScheme(createNoopSigner(address), {
      rpcUrl: env.SI_SOLANA_RPC,
      transactionVersions: [0],
    });
    const req = row.offer.accepts[0];
    const { payload } = await client.createPaymentPayload(2, req);
    const proof = await inspectPayment(
      { x402Version: 2, payload, accepted: req, resource: row.offer.resource },
      row.offer,
      { unsignedFor: address, randomMemo: true },
    );
    check(authorize(row) === address, 'Wallet changed', 409);
    check(
      s.run(
        `UPDATE data_orders SET state='prepared',message_hash=?,proof=? WHERE id=? AND state='quoted'`,
        proof.message,
        JSON.stringify(proof),
        id,
      ).changes,
      'Offer superseded',
      409,
    );
    return { address, transaction: payload.transaction };
  }
  async function recover(owner, id, fromPurchase = false) {
    const row = get(owner, id);
    check(row.submitted != null, 'Payment not submitted', 409);
    if (row.state !== 'pending') return { id, state: row.state, receipt: JSON.parse(row.receipt) };
    if (!fromPurchase && clock() - row.submitted < 20000) return { id, state: 'pending' };
    let receipt;
    try {
      receipt = await reconcilePayment(rpc, row);
    } catch {
      /* RPC is retried without submitting payment again */
    }
    if (!receipt) return { id, state: 'pending' };
    return s.atomic(() => {
      const current = get(owner, id);
      const state = current.evidence ? 'delivered' : 'paid_missing_data';
      if (current.state === 'pending') {
        s.run(
          'UPDATE data_orders SET state=?,signature=?,receipt=? WHERE id=?',
          state,
          receipt.transaction,
          JSON.stringify(receipt),
          id,
        );
        s.entry(
          owner,
          'dataPurchase',
          {
            coin: row.coin,
            symbol: row.symbol,
            mint: row.mint,
            signature: receipt.transaction,
            microUSDC: row.amount,
            evidence: JSON.parse(current.evidence),
            source: 'CoinGecko x402',
            observedAt: new Date(row.submitted).toISOString(),
          },
          { ref: id },
        );
      }
      return { id, state, receipt };
    });
  }
  async function purchase(owner, id, signed) {
    const row = get(owner, id);
    if (row.submitted != null) return recover(owner, id);
    check(row.state === 'prepared', 'No prepared payment', 409);
    const req = row.offer.accepts[0];
    const payment = {
      x402Version: 2,
      resource: row.offer.resource,
      accepted: req,
      payload: { transaction: signed },
    };
    const proof = await inspectPayment(payment, row.offer, { randomMemo: true });
    const claimed = s.atomic(() => {
      check(
        authorize(row) === proof.payer && row.message_hash === proof.message,
        'Signed transaction changed',
        409,
      );
      return s.run(
        `UPDATE data_orders SET state='pending',submitted=? WHERE id=? AND state='prepared'`,
        clock(),
        id,
      ).changes;
    });
    if (!claimed) return recover(owner, id);
    try {
      const result = await transport(base + row.mint, {
        redirect: 'error',
        signal: AbortSignal.timeout(16000),
        headers: { 'PAYMENT-SIGNATURE': encodePaymentSignatureHeader(payment) },
      });
      const h = result.headers.get('payment-response');
      const claim = h ? decodePaymentResponseHeader(h) : null;
      const signature =
        claim?.success && claim.network === req.network && validSignature(claim.transaction)
          ? claim.transaction
          : null;
      const evidence = result.ok ? extractEvidence(await result.json(), row.mint) : null;
      s.run(
        "UPDATE data_orders SET signature=?,evidence=? WHERE id=? AND state='pending'",
        signature,
        evidence ? JSON.stringify(evidence) : null,
        id,
      );
    } catch {
      /* The provider may already have submitted. Only reconcile. */
    }
    return recover(owner, id, true);
  }
  function status(owner) {
    const orders = s.many(
      `SELECT id,coin,symbol,state,submitted,amount FROM data_orders
      WHERE owner=? AND state IN ('pending','paid_missing_data') ORDER BY submitted DESC`,
      owner,
    );
    return { orders, ...budget(owner) };
  }
  return { quote, prepare, purchase, recover, status };
}
