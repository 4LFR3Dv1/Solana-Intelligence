import { randomUUID } from 'node:crypto';
import bs58 from 'bs58';
import { getTransactionDecoder } from '@solana/kit';
import { check } from './space.mjs';
import { currentReview, checkTradeCap, SOL } from './trades.mjs';
import { signedBy, solanaRpc } from './economy/solana.mjs';
import { network, jupiterQuote, simulate, units } from './jupiter.mjs';

function inspect(wire, order) {
  check(typeof wire === 'string' && wire.length <= 1644, 'Invalid swap transaction');
  const bytes = Buffer.from(wire, 'base64');
  const prepared = Buffer.from(order.wire, 'base64');
  // v0, one shortvec signature count, one Ed25519 signature, then the entire reviewed message.
  check(
    bytes[0] === 1 &&
      prepared[0] === 1 &&
      bytes.toString('base64') === wire &&
      bytes.subarray(65).equals(prepared.subarray(65)),
    'Wallet modified the reviewed transaction.',
    409,
  );
  const tx = getTransactionDecoder().decode(bytes);
  const signature = tx.signatures[order.q.wallet];
  check(signedBy(tx.messageBytes, order.q.wallet, signature), 'Invalid swap signature', 403);
  return bs58.encode(signature);
}
function fill(tx, order, signature) {
  const { q, limits, fee, rent } = order;
  const m = tx.meta;
  check(
    m.fee === fee &&
      Number.isSafeInteger(m.preBalances[0]) &&
      Number.isSafeInteger(m.postBalances[0]) &&
      Number.isSafeInteger(tx.slot) &&
      Number.isSafeInteger(tx.blockTime),
    'Incomplete swap metadata',
    409,
  );
  const sol = BigInt(m.postBalances[0]) - BigInt(m.preBalances[0]) + BigInt(fee + rent);
  function delta(mint, d) {
    if (mint === SOL) return sol;
    const balance = (xs) =>
      xs
        .filter((a) => a.owner === q.wallet && a.mint === mint)
        .reduce((sum, b) => {
          check(b.uiTokenAmount.decimals === d, 'Token decimals changed', 409);
          return sum + BigInt(b.uiTokenAmount.amount);
        }, 0n);
    return balance(m.postTokenBalances) - balance(m.preTokenBalances);
  }
  const buy = q.side === 'buy';
  const input = -delta(limits.inputMint, buy ? 6 : limits.decimals);
  const output = delta(limits.outputMint, buy ? limits.decimals : 6);
  check(
    input === BigInt(limits.input) && output >= BigInt(limits.minimum) && (q.mint === SOL || sol === 0n),
    'Final balances require manual review.',
    409,
  );
  const quantity = Number(units(buy ? output : input, limits.decimals));
  const usd = Number(units(buy ? input : output, 6));
  return {
    coin: q.coin,
    symbol: q.symbol,
    side: q.side,
    mint: q.mint,
    signature,
    quantity,
    price: usd / quantity,
    cents: Math.round(usd * 100),
    observedAt: new Date(tx.blockTime * 1000).toISOString(),
    source: 'Solana RPC',
    slot: tx.slot,
    feeLamports: fee,
    rentLamports: rent,
    input: units(input, buy ? 6 : limits.decimals),
    output: units(output, buy ? limits.decimals : 6),
  };
}
export function nativeSwaps({
  space: s,
  env = process.env,
  request = fetch,
  rpc = solanaRpc(env.SI_SOLANA_RPC || 'https://api.mainnet-beta.solana.com'),
}) {
  s.db.exec(`CREATE TABLE IF NOT EXISTS native_swaps (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, review TEXT UNIQUE NOT NULL, state TEXT NOT NULL,
    expires INTEGER NOT NULL, symbol TEXT NOT NULL, payload TEXT NOT NULL, signature TEXT UNIQUE, receipt TEXT);
    CREATE INDEX IF NOT EXISTS swap_history ON native_swaps(owner,state);`);
  const enabled = () => env.SI_JUPITER_EXECUTION === '1';
  const status = (owner) =>
    s.many(
      `SELECT id,symbol,state,signature FROM native_swaps WHERE owner=?
    AND state IN ('pending','failed','unresolved') ORDER BY (state='pending') DESC,expires DESC LIMIT 50`,
      owner,
    );
  const find = (owner, id) => {
    const row = s.one('SELECT * FROM native_swaps WHERE owner=? AND id=?', owner, id);
    check(row, 'Swap unavailable', 404);
    return row;
  };
  function validate(owner, id, build) {
    const q = currentReview(s, owner, id);
    check(q.mint, 'Missing Solana mint', 409);
    if (build) {
      checkTradeCap(s,owner,q);
      check(enabled(), 'Native execution disabled', 403);
      check(
        q.wallet && s.one('SELECT address FROM wallets WHERE owner=?', owner)?.address === q.wallet,
        'Wallet changed. Refresh the trade.',
        409,
      );
      check(
        !s.one("SELECT id FROM native_swaps WHERE owner=? AND state='pending'", owner),
        'Check your pending swap in the journal first.',
        409,
      );
    }
    return q;
  }
  async function quote(owner, review, build = false) {
    const q = validate(owner, review, build);
    const expires = Math.min(q.expires, Date.now() + (build ? 40000 : 20000));
    if (build) await network(rpc);
    const order = await jupiterQuote(q, { env, rpc, request }, build);
    const result = {
      ...order.summary,
      expires,
      canSimulate: enabled() && !!q.wallet && !order.summary.blocked,
    };
    if (!build) {
      validate(owner, review, false);
      check(expires > Date.now(), 'Quote expired', 409);
      return result;
    }
    check(!order.summary.blocked, 'Price impact or deviation exceeds the safety limit.', 409);
    const simulation = await simulate(q, order, rpc);
    const id = randomUUID();
    s.atomic(() => {
      validate(owner, review, true);
      check(expires > Date.now(), 'Simulation expired. Refresh the trade.', 409);
      s.run("DELETE FROM native_swaps WHERE state='ready' AND (owner=? OR expires<=?)", owner, Date.now());
      s.run(
        `INSERT INTO native_swaps(id,owner,review,state,expires,symbol,payload)
        VALUES(?,?,?,'ready',?,?,?)`,
        id,
        owner,
        review,
        expires,
        q.symbol,
        JSON.stringify({ q, limits: order.limits, ...simulation }),
      );
    });
    return { ...result, ...simulation, id };
  }
  async function recover(owner, id) {
    const row = find(owner, id);
    check(row.signature, 'This swap was never submitted', 409);
    if (!['pending', 'unresolved'].includes(row.state)) return { state: row.state, ref: row.receipt };
    const order = JSON.parse(row.payload);
    await network(rpc);
    const tx = await rpc('getTransaction', [
      row.signature,
      { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 0 },
    ]);
    if (!tx?.meta) {
      const height = await rpc('getBlockHeight', [{ commitment: 'finalized' }]);
      if (Number.isSafeInteger(height) && height > order.lastBlock) {
        const statuses = await rpc('getSignatureStatuses', [
          [row.signature],
          { searchTransactionHistory: true },
        ]);
        if (statuses?.value?.[0] === null)
          s.run("UPDATE native_swaps SET state='unresolved' WHERE id=? AND state='pending'", id);
      }
      return { state: find(owner, id).state };
    }
    check(inspect(tx.transaction[0], order) === row.signature, 'Unexpected finalized transaction', 409);
    return s.atomic(() => {
      const current = find(owner, id);
      if (!['pending', 'unresolved'].includes(current.state))
        return { state: current.state, ref: current.receipt };
      if (tx.meta.err != null) {
        s.run("UPDATE native_swaps SET state='failed',payload='{}' WHERE id=?", id);
        return { state: 'failed' };
      }
      check(tx.meta.err === null, 'Incomplete RPC response', 409);
      const data = fill(tx, order, row.signature);
      const prior = s.one("SELECT owner,id FROM items WHERE kind='swap' AND ref=?", row.signature);
      check(!prior || prior.owner === owner, 'Receipt already recorded', 409);
      const ref = prior?.id ?? s.entry(owner, 'swap', data, { ref: row.signature });
      s.run("UPDATE native_swaps SET state='finalized',receipt=?,payload='{}' WHERE id=?", ref, id);
      return { state: 'finalized', ref };
    });
  }
  async function submit(owner, id, signed) {
    const row = find(owner, id);
    if (row.state !== 'ready') return recover(owner, id);
    const order = JSON.parse(row.payload);
    validate(owner, row.review, true);
    check(row.expires > Date.now(), 'Swap review expired', 409);
    const signature = inspect(signed, order);
    await network(rpc);
    const height = await rpc('getBlockHeight', [{ commitment: 'confirmed' }]);
    s.atomic(() => {
      validate(owner, row.review, true);
      check(
        row.expires > Date.now() && Number.isSafeInteger(height) && height <= order.lastBlock,
        'Swap expired. Request a new simulation.',
        409,
      );
      check(
        s.run(
          "UPDATE native_swaps SET state='pending',signature=? WHERE id=? AND state='ready'",
          signature,
          id,
        ).changes,
        'Simulation superseded',
        409,
      );
      s.run('DELETE FROM reviews WHERE id=?', row.review);
    });
    // The durable signature is the recovery key. A timeout must never result in a second broadcast.
    try {
      const sent = await rpc('sendTransaction', [
        signed,
        { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 0 },
      ]);
      if (sent === signature) return await recover(owner, id);
    } catch {}
    return { state: 'pending' };
  }
  return { quote, submit, recover, status };
}
