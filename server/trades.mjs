import { createPublicKey, randomUUID, verify } from 'node:crypto';
import bs58 from 'bs58';
import { check } from './space.mjs';

export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
export const SOL = 'So11111111111111111111111111111111111111112';
const address = (v) =>
  typeof v === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) && bs58.decode(v).length === 32;
const supported = (s, owner) => check(s.account(owner).prefs.assist, 'Enable trade assistance first', 403);
const wallet = (s, owner) => s.one('SELECT address FROM wallets WHERE owner=?', owner)?.address;
export function initTrading(s) {
  s.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS verified_trade ON items(ref) WHERE kind='swap'`);
}
export function walletAction(s, owner, b, host) {
  if (b.action === 'disconnect') return s.run('DELETE FROM wallets WHERE owner=?', owner);
  check(address(b.address), 'Invalid Solana address');
  if (b.action === 'challenge') {
    const expires = Date.now() + 300000;
    const message = [
      host + ' wants to verify your Solana address',
      b.address,
      'Account @' + owner,
      'This message does not authorize transactions.',
      'Nonce ' + randomUUID(),
      'Expires ' + new Date(expires).toISOString(),
    ].join('\n');
    s.run(
      `INSERT INTO wallets(owner,challenge,expires) VALUES(?,?,?)
      ON CONFLICT(owner) DO UPDATE SET challenge=excluded.challenge, expires=excluded.expires`,
      owner,
      message,
      expires,
    );
    return { message };
  }
  const row = s.one('SELECT * FROM wallets WHERE owner=?', owner);
  check(
    row?.expires > Date.now() && row.challenge.split('\n')[1] === b.address,
    'Request a new wallet connection',
    409,
  );
  const publicKey = createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), bs58.decode(b.address)]),
    format: 'der',
    type: 'spki',
  });
  check(
    typeof b.signature === 'string' &&
      /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(b.signature) &&
      verify(null, Buffer.from(row.challenge), publicKey, bs58.decode(b.signature)),
    'Signature not verified',
    403,
  );
  s.run('UPDATE wallets SET address=?,challenge=NULL,expires=NULL WHERE owner=?', b.address, owner);
}
export function marketFacts(asset) {
  const { id: coin, symbol, price, change24h, rvol, liquidityUsd, observedAt } = asset;
  return { coin, symbol, price, change24h, rvol, liquidityUsd, observedAt, source: 'CoinGecko' };
}
function original(s, owner, ref) {
  if (!ref) return null;
  const post = s.profile(ref.owner, owner, ref.id).posts[0];
  check(post && post.id === ref.id && ['swap', 'paper'].includes(post.kind), 'Trade unavailable', 404);
  return post;
}
export async function review(s, owner, b, market, liquidity) {
  supported(s, owner);
  const source = original(s, owner, b.copy);
  const coin = source?.coin ?? b.coin;
  const side = source?.side ?? b.side;
  check(
    ['buy', 'sell'].includes(side) && typeof b.amount === 'string' && /^\d{1,7}(\.\d{1,2})?$/.test(b.amount),
    'Enter a valid USD amount',
  );
  const cents = Math.round(Number(b.amount) * 100);
  check(cents >= 100 && cents <= 100000000, 'Enter between $1 and $1,000,000');
  const converting = coin === 'tether';
  if (converting) check(side === 'sell', 'Choose USDT to USDC');
  const asset = (await market(converting)).assets.find((a) => a.id === coin);
  if (converting) check(asset?.tokenAddress === USDT && asset.symbol === 'USDT', 'Unverified USDT mint', 409);
  check(asset?.price > 0 && Number.isFinite(asset.price), 'Asset unavailable', 409);
  const pool = !asset.tokenAddress ? await liquidity(asset.id).catch(() => null) : null;
  const mint = asset.tokenAddress ?? pool?.address;
  const now = Date.now();
  const seen = Date.parse(asset.observedAt);
  check(
    Number.isFinite(seen) && seen <= now + 60000 && now - seen < 300000,
    'Price is out of date. Refresh the market.',
    409,
  );
  const review = {
    id: randomUUID(),
    wallet: wallet(s, owner) ?? null,
    ...marketFacts(asset),
    side,
    cents,
    quantity: converting ? cents / 100 : cents / 100 / asset.price,
    ...(converting ? { exactInput: String(cents * 10000) } : {}),
    liquidityUsd: asset.liquidityUsd ?? pool?.reserveUsd ?? null,
    mint: address(mint) && mint !== USDC ? mint : null,
    expires: Math.min(now + 60000, seen + 300000),
    copy: source
      ? { owner: source.owner, id: source.id, price: source.price, at: source.at, kind: source.kind }
      : null,
  };
  check(
    Number.isFinite(review.quantity) && review.quantity > 0 && (!source?.mint || review.mint === source.mint),
    'Token identity changed',
    409,
  );
  supported(s, owner);
  s.run('DELETE FROM reviews WHERE expires<? OR owner=?', now, owner);
  s.run('INSERT INTO reviews VALUES(?,?,?,?)', review.id, owner, review.expires, JSON.stringify(review));
  return review;
}
export function currentReview(s, owner, id) {
  supported(s, owner);
  const row = s.one('SELECT * FROM reviews WHERE id=? AND owner=?', id, owner);
  check(row && row.expires > Date.now(), 'Review expired or already used. Refresh the price.', 409);
  const q = JSON.parse(row.payload);
  original(s, owner, q.copy);
  return q;
}
export function checkTradeCap(s, owner, q) {
  const cap = s.account(owner).prefs.tradeCap;
  check(!cap || q.cents <= cap, 'Above your per-trade limit. Reduce the amount or update Customize.', 403);
}
export function confirm(s, owner, id, mode) {
  return s.atomic(() => {
    const { copy, expires, id: reviewId, wallet: reviewedWallet, ...q } = currentReview(s, owner, id);
    s.run('DELETE FROM reviews WHERE id=?', id);
    if (mode === 'jupiter') {
      checkTradeCap(s, owner, q);
      const account = wallet(s, owner);
      check(account && account === reviewedWallet && q.mint, 'Wallet changed. Please review again.');
      const pair = q.side === 'buy' ? [USDC, q.mint] : [q.mint, USDC];
      const link = 'https://jup.ag/swap/' + pair.join('-');
      const ref = s.entry(owner, 'handoff', { ...q, account, link });
      return { link, ref };
    }
    check(mode === 'paper' && !q.exactInput, 'Conversion is only available through Jupiter');
    const qty = s.one('SELECT quantity FROM holdings WHERE owner=? AND coin=?', owner, q.coin)?.quantity ?? 0;
    const buy = q.side === 'buy';
    check(buy ? s.account(owner).cents >= q.cents : qty >= q.quantity, 'Insufficient paper balance', 409);
    s.run('UPDATE accounts SET cents=cents+? WHERE handle=?', buy ? -q.cents : q.cents, owner);
    s.run(
      'INSERT OR REPLACE INTO holdings VALUES(?,?,?)',
      owner,
      q.coin,
      buy ? qty + q.quantity : qty - q.quantity,
    );
    return { ref: s.entry(owner, 'paper', q) };
  });
}
export async function finalizedTx(signature) {
  const response = await fetch(process.env.SI_SOLANA_RPC || 'https://api.mainnet-beta.solana.com', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTransaction',
      params: [
        signature,
        { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 },
      ],
    }),
  });
  const { result } = await response.json();
  check(result, 'Finalized transfer unavailable. Check the signature or retry later.', 409);
  return result;
}

// Record only finalized Jupiter swaps signed by the linked account. Amounts come from
// observed balance deltas, never from the handoff or a visitor-supplied fill.
export async function reconcile(s, owner, b, fetchTx = finalizedTx) {
  const row = s.one("SELECT * FROM items WHERE owner=? AND id=? AND kind='handoff'", owner, b.id);
  check(row, 'Pending swap unavailable', 404);
  const q = JSON.parse(row.data);
  check(
    typeof b.signature === 'string' && /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(b.signature),
    'Invalid signature',
  );
  check(q.account === wallet(s, owner), 'Reconnect the original wallet');
  const tx = await fetchTx(b.signature);
  const msg = tx.transaction?.message,
    m = tx.meta;
  const index = msg?.accountKeys?.findIndex((k) => k.pubkey === q.account && k.signer);
  check(
    m?.err === null &&
      index >= 0 &&
      tx.transaction.signatures[0] === b.signature &&
      tx.blockTime * 1000 >= row.at - 30000 &&
      msg.instructions.some((i) => i.programId === 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'),
    'Expected a finalized Jupiter v6 swap signed by your wallet',
  );
  function balance(list, mint) {
    return list
      .filter((a) => a.owner === q.account && a.mint === mint)
      .reduce((sum, a) => sum + Number(a.uiTokenAmount.uiAmountString), 0);
  }
  const delta = (mint) => balance(m.postTokenBalances, mint) - balance(m.preTokenBalances, mint);
  const units =
    q.mint === SOL
      ? (m.postBalances[index] - m.preBalances[index] + (index === 0 ? m.fee : 0)) / 1e9
      : delta(q.mint);
  const usd = delta(USDC);
  check(
    q.side === 'buy' ? units > 0 && usd < 0 : units < 0 && usd > 0,
    'Wallet changes do not match this pair and side',
  );
  check(q.account === wallet(s, owner), 'Wallet changed', 409);
  return s.atomic(() => {
    check(!s.one("SELECT id FROM items WHERE kind='swap' AND ref=?", b.signature), 'Already recorded', 409);
    check(s.run('DELETE FROM items WHERE id=?', b.id).changes, 'Already recorded', 409);
    const { coin, symbol, side, mint } = q;
    return {
      ref: s.entry(
        owner,
        'swap',
        {
          coin,
          symbol,
          side,
          mint,
          signature: b.signature,
          price: Math.abs(usd / units),
          cents: Math.round(Math.abs(usd) * 100),
          quantity: Math.abs(units),
          observedAt: new Date(tx.blockTime * 1000).toISOString(),
          source: 'Solana RPC',
        },
        { ref: b.signature },
      ),
    };
  });
}
