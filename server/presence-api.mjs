import { balances, inventory } from './balances.mjs';
import { stablePrice } from './coingecko.mjs';
import { USDT } from './trades.mjs';
import { createSpace, check } from './space.mjs';
import { confirm, review, reconcile, initTrading, walletAction, marketFacts } from './trades.mjs';
import { dataBuyer } from './economy/buyer.mjs';
import { investigate } from './economy/intelligence.mjs';
import { nativeSwaps } from './swaps.mjs';
import { economyApi } from './economy/seller.mjs';

export function presenceApi({ space = createSpace(), snapshot, liquidityOf, providers = {} }) {
  initTrading(space);
  const buyer = dataBuyer({ ...providers.data, space, snapshot, liquidityOf });
  const swaps = nativeSwaps({ ...providers.swaps, space });
  const economy = economyApi({ config: providers.seller, space, snapshot, liquidityOf, throttle });
  const { market, checkout } = economy;
  const workspace = (user) => ({
    ...space.home(user),
    dataPurchases: buyer.status(user),
    swaps: swaps.status(user),
  });
  const limits = new Map();
  function throttle(key, n) {
    const now = Date.now();
    if (limits.size > 5000) for (const [k, v] of limits) if (v.until <= now) limits.delete(k);
    if (!limits.has(key) || limits.get(key).until <= now) limits.set(key, { until: now + 60000, count: 0 });
    check(++limits.get(key).count <= n, 'Too many requests. Retry in one minute.', 429);
  }
  function owner(req) {
    return space.session(req.headers.cookie);
  }
  async function handle(req, res, url, send, read) {
    try {
      const who = owner(req);
      const home = () => (who ? workspace(who) : null);
      if (req.method === 'GET') {
        const target = url.searchParams.get('profile');
        if (target)
          return send(res, 200, {
            ...space.profile(target, who, url.searchParams.get('item')),
            listings: market.browse(target).listings,
          });
        return send(res, 200, home());
      }
      check(req.method === 'POST' && req.headers['x-si'] === 'workspace', 'Invalid workspace request', 403);
      const raw = await read(req);
      let b;
      try {
        b = JSON.parse(raw);
      } catch {}
      check(typeof b?.action === 'string');
      const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
      const cookie = (token, age) =>
        res.setHeader(
          'Set-Cookie',
          `si_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`,
        );
      if (b.action === 'logout') {
        check(b.actor === who, 'Account changed. Reload this tab.', 409);
        space.logout(req.headers.cookie);
        cookie('', 0);
        return send(res, 200, null);
      }
      if (['login', 'register'].includes(b.action)) {
        throttle('auth:' + req.socket.remoteAddress, 20);
        const token = await space.auth(b);
        space.logout(req.headers.cookie);
        cookie(token, 2592000);
        return send(res, 200, workspace(b.handle));
      }
      if (b.action === 'balances' || b.action === 'inventory') {
        check((who || null) === (b.actor || null), 'Account changed. Reload this tab.', 409);
        const address = who
          ? space.one('SELECT address FROM wallets WHERE owner=?', who)?.address
          : b.address;
        check(address && address === b.address, 'Reconnect your wallet.', 409);
        throttle('balance:' + (who || req.socket.remoteAddress), 12);
        throttle('rpc:all', 60);
        const result = await (b.action === 'inventory' ? inventory : balances)(address, providers.swaps?.rpc);
        if (who)
          check(
            space.one('SELECT address FROM wallets WHERE owner=?', who)?.address === address,
            'Wallet changed.',
            409,
          );
        return send(res, 200, result);
      }
      check(who, 'Sign in to continue', 401);
      check(b.actor === who, 'Account changed. Reload this tab.', 409);
      throttle('user:' + who, 100);
      if (b.action === 'indexProfile') {
        market.index(who,b.value);
        return send(res,200,{indexed:b.value});
      }
      if (b.action === 'network')
        return send(res, 200, {
          ...market.browse(null, b.query, b.offset, b.id ?? null),
          dashboard: market.dashboard(who),
        });
      if (b.action === 'publishService') return send(res, 200, await market.publish(who, b));
      if (b.action === 'watchService') return send(res, 200, market.grant(who, b.id, b.hours));
      if (b.action === 'revokeWatch') {
        market.revoke(who, b.id);
        return send(res, 200, { revoked: true });
      }
      if (b.action === 'withdrawService') {
        market.withdraw(who, b.id);
        return send(res, 200, { withdrawn: true });
      }
      if (b.action === 'prepareService') {
        throttle('contracts:' + who, 10);
        return send(res, 200, await checkout.prepare(who, b.id));
      }
      if (b.action === 'challenge') return send(res, 200, walletAction(space, who, b, req.headers.host));
      if (b.action === 'review')
        return send(
          res,
          200,
          await review(
            space,
            who,
            b,
            async (convert) =>
              convert ? { assets: [{ ...(await stablePrice()), tokenAddress: USDT }] } : snapshot(),
            liquidityOf,
          ),
        );
      if (['quoteSwap', 'simulateSwap'].includes(b.action)) {
        throttle('jupiter:' + who, 12);
        return send(res, 200, await swaps.quote(who, b.id, b.action === 'simulateSwap'));
      }
      if (b.action === 'offerData') {
        throttle('provider:' + who, 10);
        return send(res, 200, await buyer.quote(who, b.coin));
      }
      if (b.action === 'prepareData') return send(res, 200, await buyer.prepare(who, b.id));
      if (b.action === 'analyze') {
        check(space.account(who).prefs.investigate, 'Investigations disabled', 403);
        const snap = await snapshot();
        const report = await investigate(
          'investigations',
          { coin: b.coin },
          { snapshot: async () => snap, liquidityOf },
        );
        const asset = snap.assets.find((a) => a.id === b.coin);
        return send(res, 200, space.draftReport(who, marketFacts(asset), report));
      }
      let result;
      if (['verify', 'disconnect'].includes(b.action)) walletAction(space, who, b, req.headers.host);
      else if (b.action === 'purchaseData') result = await buyer.purchase(who, b.id, b.signed);
      else if (b.action === 'recoverData') result = await buyer.recover(who, b.id);
      else if (b.action === 'saveReport') result = { ref: space.saveReport(who, b.id) };
      else if (b.action === 'confirm') result = confirm(space, who, b.id, b.mode);
      else if (b.action === 'reconcile') result = await reconcile(space, who, b);
      else if (b.action === 'submitSwap') result = await swaps.submit(who, b.id, b.signed);
      else if (b.action === 'checkSwap') result = await swaps.recover(who, b.id);
      else if (b.action === 'purchaseService') result = await checkout.resolve(who, b.id, b.signed);
      else if (b.action === 'recoverService') result = await checkout.resolve(who, b.id);
      else if (b.action === 'research') {
        check(space.account(who).prefs.investigate, 'Enable investigations in settings', 403);
        const a = (await snapshot()).assets.find((a) => a.id === b.coin);
        check(a && Number.isFinite(a.price) && a.price > 0, 'Missing price. Try again later.', 409);
        const pool = !a.tokenAddress ? await liquidityOf(a.id).catch(() => null) : null;
        check(space.account(who).prefs.investigate, 'Investigation permission revoked', 403);
        result = {
          ref: space.entry(who, 'investigation', {
            ...marketFacts(a),
            liquidityUsd: a.liquidityUsd ?? pool?.reserveUsd ?? null,
            mint: a.tokenAddress ?? pool?.address ?? null,
          }),
        };
      } else space.edit(who, b);
      return send(res, 200, { ...home(), result });
    } catch (e) {
      return send(res, e.status || 502, {
        error: e.status ? e.message : 'Workspace request failed. Check the data source and retry.',
      });
    }
  }
  function record(who, result) {
    const o = result.observation;
    if (!o?.coin || !o.market || !space.account(who)?.prefs.investigate) return;
    // Never publish a user's prompt, free-form model output or journal paths.
    space.entry(who, 'investigation', {
      ...marketFacts({ ...o.market, id: o.coin, symbol: o.symbol, observedAt: o.fetchedAt }),
    });
  }
  async function scan(markets) {
    if (!space.one("SELECT 1 FROM accounts WHERE json_extract(prefs,'$.monitor')=1 LIMIT 1")) return;
    space.observe(await markets());
    await market.scan();
  }
  return { handle, owner, record, scan, space, throttle, economy };
}
