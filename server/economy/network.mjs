import { randomUUID } from 'node:crypto';
import { isAddress } from '@solana/kit';
import { check } from '../space.mjs';
import { investigate } from './intelligence.mjs';
import { checkRecipient } from './solana.mjs';

const rules = {
  drawdown: {
    name: 'Drawdown watch',
    unit: '%',
    metric: (f) => -f.downside?.maxDrawdownPct,
    service: 'risk',
  },
  turnover: {
    name: 'Liquidity turnover',
    unit: '×',
    metric: (f) => f.liquidity?.turnoverToReserve,
    service: 'liquidity',
  },
  volume: {
    name: 'Volume surge',
    unit: '×',
    metric: (f) => f.volumeVsSevenDayMean,
    service: 'investigations',
  },
};
export const networkPath = /^network\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export function creatorNetwork({ space: s, snapshot, liquidityOf, clock, config }) {
  s.db.exec(`
  CREATE TABLE IF NOT EXISTS listings(
    id TEXT PRIMARY KEY,owner TEXT NOT NULL,agent TEXT NOT NULL,coin TEXT NOT NULL,symbol TEXT NOT NULL,
    rule TEXT NOT NULL,threshold REAL NOT NULL,amount INTEGER NOT NULL,recipient TEXT,network TEXT,
    created INTEGER NOT NULL,withdrawn INTEGER);
  CREATE UNIQUE INDEX IF NOT EXISTS current_listing ON listings(owner,coin,rule) WHERE withdrawn IS NULL;
  CREATE INDEX IF NOT EXISTS listing_date ON listings(created DESC) WHERE withdrawn IS NULL;
  CREATE TABLE IF NOT EXISTS contracts(
    order_id TEXT PRIMARY KEY REFERENCES service_orders(id),listing TEXT NOT NULL REFERENCES listings(id),
    customer TEXT,revision INTEGER,wallet TEXT,prepared TEXT,record TEXT UNIQUE);
  CREATE INDEX IF NOT EXISTS sales ON contracts(listing);
  CREATE INDEX IF NOT EXISTS purchases ON contracts(customer);
  CREATE TABLE IF NOT EXISTS strategy_watches(
    id TEXT PRIMARY KEY,customer TEXT NOT NULL,listing TEXT NOT NULL REFERENCES listings(id),
    expires INTEGER NOT NULL,observed INTEGER,met INTEGER NOT NULL DEFAULT 0,UNIQUE(customer,listing));
  CREATE TRIGGER IF NOT EXISTS watch_withdrawn AFTER UPDATE OF withdrawn ON listings
    WHEN NEW.withdrawn IS NOT NULL BEGIN
    DELETE FROM strategy_watches WHERE listing=NEW.id;
  END;
  CREATE TRIGGER IF NOT EXISTS watch_permission AFTER UPDATE OF prefs ON accounts
    WHEN json_extract(NEW.prefs,'$.monitor')=0 OR json_extract(NEW.prefs,'$.investigate')=0 BEGIN
    DELETE FROM strategy_watches WHERE customer=NEW.handle;
  END;
  CREATE TRIGGER IF NOT EXISTS creator_permission AFTER UPDATE OF prefs ON accounts
    WHEN json_extract(NEW.prefs,'$.investigate')=0 BEGIN
    UPDATE listings SET withdrawn=unixepoch()*1000 WHERE owner=NEW.handle AND withdrawn IS NULL;
  END;
  CREATE TRIGGER IF NOT EXISTS listings_private AFTER UPDATE OF visible ON accounts
    WHEN NEW.visible=0 BEGIN
    UPDATE listings SET withdrawn=unixepoch()*1000 WHERE owner=NEW.handle AND withdrawn IS NULL;
  END;
  CREATE TRIGGER IF NOT EXISTS listings_wallet_removed AFTER DELETE ON wallets BEGIN
    UPDATE listings SET withdrawn=unixepoch()*1000 WHERE owner=OLD.owner AND amount>0 AND withdrawn IS NULL;
  END;
  CREATE TRIGGER IF NOT EXISTS listings_wallet_change AFTER UPDATE OF address ON wallets
    WHEN NEW.address IS NOT OLD.address BEGIN
    UPDATE listings SET withdrawn=unixepoch()*1000 WHERE owner=OLD.owner AND amount>0 AND withdrawn IS NULL;
  END;`);
  s.db.exec(`CREATE TABLE IF NOT EXISTS market_settings(owner TEXT PRIMARY KEY,indexed INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS stop_index AFTER UPDATE OF visible ON accounts WHEN NEW.visible=0 BEGIN
      DELETE FROM market_settings WHERE owner=NEW.handle;
    END;`);
  function index(owner,value) {
    check(typeof value==='boolean' && (!value || s.account(owner).visible),'Publish a profile before enabling indexing');
    s.run('INSERT OR REPLACE INTO market_settings VALUES(?,?)',owner,Number(value));
  }
  const active = `SELECT l.* FROM listings l JOIN accounts a ON a.handle=l.owner
    LEFT JOIN wallets w ON w.owner=l.owner WHERE l.withdrawn IS NULL AND a.visible=1 AND
    (l.amount=0 OR l.recipient=w.address)`;
  const wallet = (owner) => s.one('SELECT address FROM wallets WHERE owner=?', owner)?.address;
  function view(row) {
    const { id, owner, agent, coin, symbol, rule, threshold, amount, created } = row;
    return {
      id,
      owner,
      agent,
      coin,
      symbol,
      rule,
      name: rules[rule].name,
      unit: rules[rule].unit,
      threshold,
      amount: String(amount),
      created,
      service: 'network/' + id,
      available: !amount || (!!config && row.network === config.network),
    };
  }
  function get(id) {
    check(typeof id === 'string' && networkPath.test('network/' + id), 'Invalid listing');
    const row = s.one(active + ' AND l.id=?', id);
    check(row, 'Service withdrawn or unavailable', 404);
    return row;
  }
  function browse(owner, query = '', offset = 0, id = null) {
    check(
      typeof query === 'string' &&
        query.length <= 64 &&
        Number.isSafeInteger(offset) &&
        offset >= 0 &&
        offset <= 1000000,
    );
    if (id !== null) return { listings: [view(get(id))], network: config?.network ?? null, next: null };
    const q = query.trim().toLowerCase().replace(/^@/, '');
    const rows = s.many(
      active +
        ` AND (? IS NULL OR l.owner=?) AND instr(lower(l.owner||' '||l.agent||' '||l.symbol||' '||l.coin||' '||l.rule),?)>0
      ORDER BY l.created DESC,l.id LIMIT 41 OFFSET ?`,
      owner ?? null,
      owner ?? null,
      q,
      offset,
    );
    return {
      listings: rows.slice(0, 40).map(view),
      next: rows.length > 40 ? offset + 40 : null,
      network: config?.network ?? null,
    };
  }
  async function run(listing, readMarket = snapshot) {
    const rule = rules[listing.rule];
    const report = await investigate(
      rule.service,
      { coin: listing.coin },
      { snapshot: readMarket, liquidityOf, clock },
    );
    const value = rule.metric(report.findings);
    check(
      Number.isFinite(value) && report.symbol === listing.symbol,
      'Strategy evidence unavailable for this asset',
      409,
    );
    return {
      ...report,
      service: 'network/' + listing.id,
      strategy: {
        owner: listing.owner,
        agent: listing.agent,
        name: rule.name,
        rule: listing.rule,
        value,
        unit: rule.unit,
        threshold: listing.threshold,
        met: value >= listing.threshold,
      },
    };
  }
  async function publish(owner, b) {
    const { coin, threshold, rule, amount } = b;
    const a = s.account(owner);
    check(a.visible && a.prefs.investigate, 'Enable investigations and publish your profile first', 403);
    check(
      typeof rule === 'string' &&
        Object.hasOwn(rules, rule) &&
        typeof coin === 'string' &&
        /^[a-z0-9_-]{1,100}$/.test(coin) &&
        Number.isFinite(threshold) &&
        threshold >= 0.1 &&
        threshold <= 100 &&
        Number.isInteger(threshold * 10) &&
        [0, 10000, 25000, 50000, 100000, 250000].includes(amount),
      'Invalid strategy terms',
    );
    const recipient = amount ? wallet(owner) : null;
    if (amount)
      check(b.network === (config?.network ?? null), 'Sales network changed. Review publication.', 409);
    if (amount)
      check(
        recipient && isAddress(recipient) && b.recipient === recipient,
        'Confirm your verified payout address',
        409,
      );
    if (amount && config) await checkRecipient(config, recipient);
    const market = await snapshot();
    const asset = market.assets.find((x) => x.id === coin);
    check(asset, 'Asset unavailable', 404);
    const row = {
      id: randomUUID(),
      owner,
      agent: a.prefs.name,
      coin,
      symbol: asset.symbol,
      rule,
      threshold,
      amount,
      recipient,
      network: amount ? (config?.network ?? null) : null,
      created: clock(),
    };
    await run(row, async () => market);
    return s.atomic(() => {
      const current = s.account(owner);
      check(
        current.visible && current.revision === a.revision && (!amount || wallet(owner) === recipient),
        'Publication details changed',
        409,
      );
      check(
        s.one('SELECT count(*) AS n FROM listings WHERE owner=? AND withdrawn IS NULL', owner).n < 12,
        'Withdraw a listing first',
        409,
      );
      check(
        s.run(
          `INSERT OR IGNORE INTO listings(id,owner,agent,coin,symbol,rule,threshold,amount,recipient,network,created)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
          row.id,
          owner,
          row.agent,
          coin,
          row.symbol,
          rule,
          threshold,
          amount,
          recipient,
          row.network,
          row.created,
        ).changes,
        'Withdraw the previous rule for this asset first',
        409,
      );
      return view(row);
    });
  }
  function withdraw(owner, id) {
    check(
      s.run(
        'UPDATE listings SET withdrawn=? WHERE owner=? AND id=? AND withdrawn IS NULL',
        clock(),
        owner,
        id,
      ).changes,
      'Listing unavailable',
      404,
    );
  }
  function dashboard(owner) {
    const totals = s.many(
      `SELECT json_extract(o.receipt,'$.network') AS network,
      COUNT(*) AS sales,CAST(sum(l.amount) AS TEXT) AS amount
      FROM contracts c JOIN listings l ON l.id=c.listing JOIN service_orders o ON o.id=c.order_id
      JOIN service_ledger e ON e.order_id=o.id AND e.event='settled' AND e.chain_tx=o.signature
      WHERE l.owner=? AND o.state='delivered' GROUP BY network`,
      owner,
    );
    const history = s.many(
      `SELECT l.symbol,l.rule,l.amount,e.at,o.signature,json_extract(o.receipt,'$.network') AS network
      FROM contracts c JOIN listings l ON l.id=c.listing JOIN service_orders o ON o.id=c.order_id
      JOIN service_ledger e ON e.order_id=o.id AND e.event='settled' AND e.chain_tx=o.signature
      WHERE l.owner=? AND o.state='delivered' ORDER BY e.seq DESC LIMIT 25`,
      owner,
    );
    const pending = s.many(
      `SELECT o.id,l.symbol,l.amount,l.owner AS creator FROM contracts c
      JOIN service_orders o ON o.id=c.order_id JOIN listings l ON l.id=c.listing
      WHERE c.customer=? AND o.state='pending'`,
      owner,
    );
    const watches = s.many(
      `SELECT w.id,w.listing,w.expires,w.observed,l.owner,l.symbol,l.rule,l.threshold
      FROM strategy_watches w JOIN listings l ON l.id=w.listing
      WHERE w.customer=? AND w.expires>? ORDER BY w.expires`,
      owner,
      clock(),
    );
    return {
      ...browse(owner),
      indexed:!!s.one('SELECT indexed FROM market_settings WHERE owner=?',owner)?.indexed,
      history,
      totals,
      pending,
      watches,
      monitoring: process.env.SI_MONITOR !== '0',
    };
  }
  function authorize(customer, listing) {
    const user = s.account(customer);
    check(user?.prefs.investigate, 'Investigations disabled', 403);
    check(listing.owner !== customer, 'Choose a service from another creator', 409);
    const address = wallet(customer);
    if (listing.amount)
      check(address && address !== listing.recipient, 'Verify a different wallet to purchase', 409);
    return { address, revision: user.revision };
  }
  function checkCustomer(contract, listing) {
    const { address, revision } = authorize(contract.customer, listing);
    check(
      address === contract.wallet && revision === contract.revision,
      'Wallet or permissions changed',
      409,
    );
  }
  function save(customer, report, id, receipt, automatic = false) {
    return s.entry(
      customer,
      'strategy',
      {
        coin: report.coin,
        symbol: report.symbol,
        observedAt: report.asOf,
        strategy: report.strategy,
        automatic,
        analysis: report,
        source: 'Network',
        microUSDC: Number(receipt?.amount ?? 0),
        network: receipt?.network,
        signature: receipt?.transaction,
      },
      { ref: id, attention: automatic },
    );
  }
  function grant(customer, id, hours) {
    check(process.env.SI_MONITOR !== '0', 'Server monitoring is disabled', 409);
    return s.atomic(() => {
      const listing = get(id);
      authorize(customer, listing);
      check(
        !listing.amount && [1, 24, 168].includes(hours) && s.account(customer).prefs.monitor,
        'Only free, time-limited monitoring can be delegated',
        403,
      );
      s.run('DELETE FROM strategy_watches WHERE expires<=?', clock());
      check(
        s.one('SELECT count(*) AS n FROM strategy_watches WHERE customer=?', customer).n < 12,
        'Revoke a watch first',
        409,
      );
      const grant = randomUUID();
      check(
        s.run(
          'INSERT OR IGNORE INTO strategy_watches(id,customer,listing,expires) VALUES(?,?,?,?)',
          grant,
          customer,
          id,
          clock() + hours * 3600000,
        ).changes,
        'Already watching this strategy',
        409,
      );
      return { id: grant };
    });
  }
  function revoke(customer, id) {
    check(
      s.run('DELETE FROM strategy_watches WHERE id=? AND customer=?', id, customer).changes,
      'Watch unavailable',
      404,
    );
  }
  async function scan() {
    if (process.env.SI_MONITOR === '0') return;
    s.run('DELETE FROM strategy_watches WHERE expires<=?', clock());
    const rows = s.many(`SELECT l.* FROM listings l WHERE l.amount=0 AND l.withdrawn IS NULL AND EXISTS(
      SELECT 1 FROM strategy_watches w WHERE w.listing=l.id)`);
    if (!rows.length) return;
    const snap = await snapshot();
    for (const listing of rows) {
      let report;
      try {
        report = await run(listing, async () => snap);
      } catch {
        continue;
      }
      const observed = Date.parse(report.asOf);
      s.atomic(() => {
        const watches = s.many(
          `SELECT w.* FROM strategy_watches w JOIN accounts a ON a.handle=w.customer
          WHERE w.listing=? AND w.expires>? AND (w.observed IS NULL OR w.observed<?)
          AND json_extract(a.prefs,'$.investigate')=1 AND json_extract(a.prefs,'$.monitor')=1`,
          listing.id,
          clock(),
          observed,
        );
        for (const watch of watches) {
          if (report.strategy.met && !watch.met) save(watch.customer, report, watch.id, null, true);
          s.run(
            'UPDATE strategy_watches SET observed=?,met=? WHERE id=?',
            observed,
            Number(report.strategy.met),
            watch.id,
          );
        }
      });
    }
  }
  return {
    get,
    index,
    enabled:!!config,
    browse,
    dashboard,
    publish,
    withdraw,
    run,
    authorize,
    checkCustomer,
    save,
    grant,
    revoke,
    scan,
  };
}
