import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import bs58 from 'bs58';
import { defaults } from '../src/preferences.js';
import { createSpace } from '../server/space.mjs';
import { presenceApi } from '../server/presence-api.mjs';
import { initTrading, review, confirm, reconcile, walletAction } from '../server/trades.mjs';

const asset = {
  id: 'solana',
  symbol: 'SOL',
  price: 100,
  tokenAddress: 'So11111111111111111111111111111111111111112',
};
const snapshot = async () => ({ assets: [{ ...asset, observedAt: new Date().toISOString() }] });
const order = { coin: 'solana', amount: '125.75', side: 'buy' };
function setup(t) {
  const s = createSpace(':memory:');
  t.after(() => s.db.close());
  initTrading(s);
  for (const h of ['alice', 'bob'])
    s.run('INSERT INTO accounts(handle,prefs) VALUES(?,?)', h, JSON.stringify(defaults()));
  return s;
}
function publish(s, id) {
  s.edit('alice', { action: 'visible', value: true });
  s.edit('alice', { action: 'share', id, value: true });
}
function proof(s) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const address = bs58.encode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  const { message } = walletAction(s, 'alice', { action: 'challenge', address }, 'test.invalid');
  return { action: 'verify', address, signature: bs58.encode(sign(null, Buffer.from(message), privateKey)) };
}
test('accounts survive a restart, enforce unique handles and invalidate logout', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'si-space-'));
  const path = join(dir, 'state.db');
  let s = createSpace(path);
  t.after(() => {
    s.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const login = { handle: 'alice', password: 'a test password' };
  const token = await s.auth({ ...login, action: 'register' });
  const cookie = 'si_session=' + token;
  await assert.rejects(s.auth({ ...login, action: 'register' }), /already/);
  s.db.close();
  s = createSpace(path);
  assert.equal(s.session(cookie), 'alice');
  assert.equal(s.session('si_session=alice'), undefined);
  await assert.rejects(s.auth({ ...login, action: 'login', password: 'different password' }), /password/);
  s.logout(cookie);
  assert.equal(s.session(cookie), undefined);
  assert.notEqual(await s.auth({ ...login, action: 'login' }), token);
});
test('public projection and clone exclude wallet, permissions, bio and private records', (t) => {
  const s = setup(t);
  walletAction(s, 'alice', proof(s));
  const secret = s.entry('alice', 'investigation', { coin: 'secret' });
  s.edit('alice', {
    action: 'save',
    revision: 1,
    prefs: {
      ...defaults(),
      color: 'Iris',
      positions: { volume_surge: { x: 0.3, y: 0.4 } },
      name: 'Ada',
      assist: false,
      assets: ['solana'],
      bio: 'my public bio',
    },
  });
  assert.throws(() => s.profile('alice', 'bob'), /unavailable/);
  const item = s.entry('alice', 'investigation', { coin: 'solana' });
  publish(s, item);
  const publicView = s.profile('alice', 'bob');
  assert.deepEqual(
    publicView.posts.map((i) => i.id),
    [item],
  );
  assert(!JSON.stringify(publicView).includes(s.home('alice').wallet));
  assert.throws(() => s.profile('alice', 'bob', secret), /unavailable/);
  assert.throws(() => s.edit('bob', { action: 'share', id: item, value: true }));
  s.edit('bob', { action: 'clone', target: 'alice', revision: 1 });
  const b = s.home('bob');
  assert.deepEqual(
    [b.prefs.color, b.prefs.name, b.prefs.assist, b.prefs.bio, b.wallet, b.items.length],
    ['Iris', 'Xenos', true, '', null, 0],
  );
  assert.deepEqual(b.prefs.positions.volume_surge, { x: 0.3, y: 0.4 });
  assert.throws(() => s.edit('bob', { action: 'save', revision: 1, prefs: defaults() }), /another tab/);
});
test('monitor records a real threshold crossing only for subscribed workspaces, with separate seen and dismiss', (t) => {
  const s = setup(t);
  s.edit('bob', { action: 'save', revision: 1, prefs: { ...defaults(), monitor: false } });
  s.observe([asset]);
  s.observe([{ ...asset, price: 105 }]);
  s.observe([{ ...asset, price: 105 }]);
  const [event] = s.home('alice').items;
  assert.equal(s.home('alice').items.length, 1);
  assert.equal(s.home('bob').items.length, 0);
  assert.throws(() => s.edit('bob', { action: 'dismiss', id: event.id }));
  s.edit('alice', { action: 'seen', seq: event.seq });
  assert(s.home('alice').items[0].attention);
  s.edit('alice', { action: 'dismiss', id: event.id });
  assert.equal(s.home('alice').items[0].attention, false);
  assert.equal(s.home('alice').cursor, event.seq);
});
test('paper ledger rejects another owner, duplicate fills, oversells, stale prices and revoked permission', async (t) => {
  const s = setup(t);
  const q = await review(s, 'alice', order, snapshot);
  assert.throws(() => confirm(s, 'bob', q.id, 'paper'));
  confirm(s, 'alice', q.id, 'paper');
  assert.throws(() => confirm(s, 'alice', q.id, 'paper'));
  assert.equal(s.home('alice').cents, 987425);
  const sell = await review(s, 'alice', { ...order, side: 'sell', amount: '200' }, snapshot);
  assert.throws(() => confirm(s, 'alice', sell.id, 'paper'), /Insufficient/);
  assert.equal(s.home('alice').cents, 987425);
  const exit = await review(s, 'alice', { ...order, side: 'sell' }, snapshot);
  confirm(s, 'alice', exit.id, 'paper');
  assert.equal(s.home('alice').cents, 1000000);
  await assert.rejects(
    review(s, 'alice', order, async () => ({ assets: [{ ...asset, observedAt: '2020-01-01' }] })),
    /out of date/,
  );
  const revoked = await review(s, 'alice', order, snapshot);
  s.edit('alice', { action: 'save', revision: 1, prefs: { ...defaults(), assist: false } });
  assert.throws(() => confirm(s, 'alice', revoked.id, 'paper'), /Enable/);
});
test('follow feed and pending copies honor withdrawal including direct links', async (t) => {
  const s = setup(t);
  s.edit('alice', { action: 'visible', value: true });
  s.edit('bob', { action: 'follow', target: 'alice', value: true });
  const q = await review(s, 'alice', order, snapshot);
  const { ref: id } = confirm(s, 'alice', q.id, 'paper');
  publish(s, id);
  assert.equal(s.home('bob').feed.length, 1);
  const copy = await review(
    s,
    'bob',
    { copy: { owner: 'alice', id }, amount: '35', side: 'sell', coin: 'bonk' },
    snapshot,
  );
  assert.deepEqual([copy.coin, copy.side, copy.cents], ['solana', 'buy', 3500]);
  s.edit('alice', { action: 'share', id, value: false });
  assert.equal(s.home('bob').feed.length, 0);
  assert.equal(s.home('bob').items.length, 0);
  assert.throws(() => confirm(s, 'bob', copy.id, 'paper'), /unavailable/);
  assert.equal(s.home('bob').cents, 1000000);
});
test('Ed25519 wallet challenges are single-use and scoped to the account and message', (t) => {
  const s = setup(t);
  const p = proof(s);
  assert.throws(() => walletAction(s, 'bob', p));
  assert.throws(() => walletAction(s, 'alice', { ...p, signature: '1'.repeat(64) }));
  walletAction(s, 'alice', p);
  assert.throws(() => walletAction(s, 'alice', p));
  assert.equal(s.home('alice').wallet, p.address);
  walletAction(s, 'alice', { action: 'disconnect' });
  assert.equal(s.home('alice').wallet, null);
});
test('a handoff is private and requires matching finalized RPC evidence', async (t) => {
  const s = setup(t);
  const p = proof(s);
  walletAction(s, 'alice', p);
  const q = await review(s, 'alice', order, snapshot);
  const { ref: id } = confirm(s, 'alice', q.id, 'jupiter');
  assert.throws(() => publish(s, id));
  const signature = '2'.repeat(88);
  const balance = {
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    owner: p.address,
    uiTokenAmount: { uiAmountString: '100' },
  };
  const tx = {
    blockTime: Math.floor(Date.now() / 1000),
    transaction: {
      signatures: [signature],
      message: {
        accountKeys: [{ pubkey: p.address, signer: true }],
        instructions: [{ programId: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4' }],
      },
    },
    meta: {
      err: null,
      preBalances: [10],
      postBalances: [1000000010],
      fee: 0,
      preTokenBalances: [balance],
      postTokenBalances: [],
    },
  };
  await assert.rejects(reconcile(s, 'alice', { id, signature }, async () => ({ ...tx, blockTime: 0 })));
  assert.equal(s.home('alice').items[0].kind, 'handoff');
  await reconcile(s, 'alice', { id, signature }, async () => tx);
  const [result] = s.home('alice').items;
  assert.equal(result.price, 100);
  assert.equal(result.kind, 'swap');
  assert.equal(result.account, undefined);
  assert.equal(s.home('alice').cents, 1000000);
});
test('model prompts, narrative and trace never enter public investigation cards', (t) => {
  const s = setup(t);
  const api = presenceApi({ space: s });
  api.record('alice', {
    runId: 'test',
    observation: { coin: 'solana', symbol: 'SOL', trace: 'secret', market: { price: 123 } },
    document: { blocks: [{ content: 'secret' }] },
  });
  const [item] = s.home('alice').items;
  publish(s, item.id);
  assert.equal(s.profile('alice').posts[0].price, 123);
  assert(!JSON.stringify(s.profile('alice')).includes('secret'));
});
