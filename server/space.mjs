import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, createHash, scrypt, timingSafeEqual, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { defaults, modules, palette, voices } from '../src/preferences.js';

const derive = promisify(scrypt);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const key = () => randomBytes(32).toString('hex');
const DAY = 86400000;
export function check(ok, message = 'Invalid request', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function settings(input) {
  check(input && typeof input === 'object');
  const { name, color, voice, bio, assets, widgets, mirror, monitor, investigate, assist, threshold } = input;
  const tradeCap = input.tradeCap ?? 0;
  check(Number.isSafeInteger(tradeCap) && (tradeCap === 0 || (tradeCap>=100 && tradeCap<=100000000)), 'Invalid per-trade limit');
  const researchCap = input.researchCap ?? 0;
  check([0, 5000, 25000, 100000, 500000, 1000000].includes(researchCap), 'Invalid data purchase limit');
  check(
    typeof name === 'string' && /^[\p{L}\d _-]{1,18}$/u.test(name.trim()),
    'Choose an agent name with up to 18 letters or digits',
  );
  check(
    typeof bio === 'string' &&
      bio.length <= 120 &&
      typeof color === 'string' &&
      Object.hasOwn(palette, color) &&
      voices.includes(voice),
  );
  check(
    [mirror, monitor, investigate, assist].every((v) => typeof v === 'boolean') &&
      [2, 4, 8, 12].includes(threshold),
  );
  check(
    Array.isArray(assets) &&
      assets.length <= 100 &&
      assets.every((id) => typeof id === 'string' && /^[a-z0-9_-]{1,100}$/.test(id)),
    'Invalid asset selection',
  );
  check(Array.isArray(widgets) && widgets.every((w) => typeof w === 'string' && Object.hasOwn(modules, w)));
  const positions = {};
  for (const id of ['volume_surge', 'asset_evidence']) {
    const p = input.positions?.[id];
    if (p && [p.x, p.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
      positions[id] = { x: p.x, y: p.y };
  }
  return {
    name: name.trim(),
    color,
    voice,
    bio: bio.trim(),
    assets: [...new Set(assets)],
    widgets: [...new Set(widgets)],
    positions,
    mirror,
    monitor,
    investigate,
    tradeCap,
    researchCap: investigate ? researchCap : 0,
    assist,
    threshold,
  };
}
function template(p) {
  const { color, assets, widgets, positions, mirror } = p;
  return { color, assets, widgets, positions, mirror };
}

export function createSpace(path = process.env.SI_SPACE_DB || '.si/private/workspaces.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS accounts(
      handle TEXT PRIMARY KEY, salt TEXT, verifier BLOB, prefs TEXT, visible INTEGER DEFAULT 0,
      revision INTEGER DEFAULT 1, cursor INTEGER DEFAULT 0, cents INTEGER DEFAULT 1000000);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, owner TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS following(owner TEXT, target TEXT, PRIMARY KEY(owner,target));
    CREATE TABLE IF NOT EXISTS items(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, owner TEXT, kind TEXT, at INTEGER,
      data TEXT, shared INTEGER DEFAULT 0, attention INTEGER DEFAULT 0, ref TEXT);
    CREATE INDEX IF NOT EXISTS timeline ON items(owner,seq);
    CREATE INDEX IF NOT EXISTS reference ON items(owner,ref);
    CREATE TABLE IF NOT EXISTS prices(owner TEXT, coin TEXT, price REAL, at INTEGER, PRIMARY KEY(owner,coin));
    CREATE TABLE IF NOT EXISTS holdings(owner TEXT, coin TEXT, quantity REAL, PRIMARY KEY(owner,coin));
    CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, owner TEXT, expires INTEGER, payload TEXT);
    CREATE TABLE IF NOT EXISTS research_snapshots(
      id TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL,facts TEXT NOT NULL,
      report TEXT NOT NULL,record_id TEXT UNIQUE);
    CREATE INDEX IF NOT EXISTS draft_expiry ON research_snapshots(expires) WHERE record_id IS NULL;
  `);
  db.exec(
    'CREATE TABLE IF NOT EXISTS wallets(owner TEXT PRIMARY KEY,address TEXT,challenge TEXT,expires INTEGER)',
  );
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const many = (sql, ...a) => db.prepare(sql).all(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  function account(handle) {
    const row = one('SELECT handle,prefs,visible,revision,cursor,cents FROM accounts WHERE handle=?', handle);
    return row && { ...row, visible: !!row.visible, prefs: JSON.parse(row.prefs) };
  }
  function session(cookie = '') {
    const token = /(?:^|;\s*)si_session=([a-f0-9]{64})(?:;|$)/.exec(cookie)?.[1];
    return (
      token && one('SELECT owner FROM sessions WHERE id=? AND expires>?', hash(token), Date.now())?.owner
    );
  }
  async function auth({ action, handle, password, prefs }) {
    check(
      typeof handle === 'string' && /^[a-z][a-z0-9_]{2,23}$/.test(handle),
      'Use 3–24 lowercase letters, digits or underscores. Start with a letter.',
    );
    check(
      typeof password === 'string' && password.length >= 10 && password.length <= 128,
      'Use 10–128 characters for your password',
    );
    const row = one('SELECT salt,verifier FROM accounts WHERE handle=?', handle);
    const salt = row?.salt || key();
    const verifier = await derive(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 });
    if (action === 'register') {
      const saved = settings({ ...defaults(), ...prefs });
      check(
        run(
          'INSERT OR IGNORE INTO accounts(handle,salt,verifier,prefs) VALUES (?,?,?,?)',
          handle,
          salt,
          verifier,
          JSON.stringify(saved),
        ).changes,
        'Handle already in use',
        409,
      );
    } else
      check(
        action === 'login' && row && timingSafeEqual(row.verifier, verifier),
        'Check your handle and password',
        401,
      );
    const token = key();
    run('DELETE FROM sessions WHERE expires<=?', Date.now());
    run('INSERT INTO sessions VALUES(?,?,?)', hash(token), handle, Date.now() + 30 * DAY);
    return token;
  }
  function entry(owner, kind, data, { attention = false, ref = null } = {}) {
    const id = randomUUID();
    run(
      'INSERT INTO items(owner,id,kind,at,data,attention,ref) VALUES(?,?,?,?,?,?,?)',
      owner,
      id,
      kind,
      Date.now(),
      JSON.stringify(data),
      Number(attention),
      ref,
    );
    return id;
  }
  const project = (r) => {
    const data = JSON.parse(r.data);
    delete data.run;
    return { id: r.id, owner: r.owner, kind: r.kind, at: r.at, ...data };
  };
  function profile(target, viewer, id) {
    const a = account(target);
    check(a?.visible, 'Profile unavailable', 404);
    const list = id
      ? many('SELECT * FROM items WHERE owner=? AND id=? AND shared=1', target, id)
      : many('SELECT * FROM items WHERE owner=? AND shared=1 ORDER BY seq DESC LIMIT 60', target);
    check(!id || list.length, 'Post unavailable', 404);
    const { name, bio, voice } = a.prefs;
    return {
      handle: target,
      name,
      bio,
      voice,
      layout: template(a.prefs),
      posts: list.map(project),
      following: !!viewer && !!one('SELECT 1 FROM following WHERE owner=? AND target=?', viewer, target),
    };
  }
  function draftReport(owner, facts, report) {
    check(account(owner)?.prefs.investigate, 'Investigations disabled', 403);
    const id = randomUUID();
    run('DELETE FROM research_snapshots WHERE record_id IS NULL AND expires<=?', Date.now());
    run(
      'INSERT INTO research_snapshots(id,owner,expires,facts,report) VALUES(?,?,?,?,?)',
      id,
      owner,
      Date.now() + 900000,
      JSON.stringify(facts),
      JSON.stringify(report),
    );
    return { id, ...report, price: facts.price, change24h: facts.change24h };
  }
  function saveReport(owner, id) {
    return atomic(() => {
      check(account(owner)?.prefs.investigate, 'Investigations disabled', 403);
      const draft = one('SELECT * FROM research_snapshots WHERE id=? AND owner=?', id, owner);
      check(draft, 'Research unavailable', 404);
      if (draft.record_id) return draft.record_id;
      check(draft.expires > Date.now(), 'Reopen research for a fresh observation', 410);
      const recordId = entry(owner, 'investigation', JSON.parse(draft.facts));
      run('UPDATE research_snapshots SET record_id=? WHERE id=?', recordId, id);
      return recordId;
    });
  }
  function home(owner) {
    const a = account(owner);
    const rows = many(
      `SELECT items.*, (SELECT report FROM research_snapshots
        WHERE record_id=items.id AND owner=items.owner) AS analysis
      FROM items WHERE owner=? AND (kind!='follow' OR EXISTS (
      SELECT 1 FROM items p JOIN accounts u ON p.owner=u.handle JOIN following f ON f.target=u.handle
      WHERE p.id=items.ref AND p.shared AND u.visible AND f.owner=items.owner))
      AND (attention=1 OR shared=1 OR kind='handoff' OR seq>? OR seq IN
        (SELECT seq FROM items WHERE owner=? ORDER BY seq DESC LIMIT 120))
      ORDER BY seq DESC`,
      owner,
      a.cursor,
      owner,
    );
    const items = rows.map((r) => ({
      ...project(r),
      ...(r.analysis ? { analysis: JSON.parse(r.analysis) } : {}),
      seq: r.seq,
      attention: !!r.attention,
      shared: !!r.shared,
    }));
    const following = many('SELECT target FROM following WHERE owner=? ORDER BY target', owner).map(
      (r) => r.target,
    );
    const feed = many(
      `SELECT i.* FROM items i JOIN accounts a ON a.handle=i.owner
      JOIN following f ON i.owner=f.target WHERE f.owner=? AND a.visible AND i.shared ORDER BY i.seq DESC LIMIT 50`,
      owner,
    ).map(project);
    const monitoring = one('SELECT count(*) AS count, max(at) AS baseline FROM prices WHERE owner=?', owner);
    return {
      ...a,
      monitoring,
      items,
      following,
      feed,
      wallet: one('SELECT address FROM wallets WHERE owner=?', owner)?.address ?? null,
      holdings: many('SELECT coin,quantity FROM holdings WHERE owner=? AND quantity>0', owner),
    };
  }
  function edit(owner, b) {
    return atomic(() => {
      const a = account(owner);
      if (b.action === 'save' || b.action === 'clone') {
        check(a.revision === b.revision, 'Workspace changed in another tab. Reload to continue.', 409);
        const next = b.action === 'clone' ? { ...a.prefs, ...profile(b.target, owner).layout } : b.prefs;
        run(
          'UPDATE accounts SET prefs=?, revision=revision+1 WHERE handle=?',
          JSON.stringify(settings(next)),
          owner,
        );
        if (next.assist !== a.prefs.assist) run('DELETE FROM reviews WHERE owner=?', owner);
        if (!next.monitor) run('DELETE FROM prices WHERE owner=?', owner);
        else
          for (const { coin } of many('SELECT coin FROM prices WHERE owner=?', owner)) {
            if (next.assets.length && !next.assets.includes(coin))
              run('DELETE FROM prices WHERE owner=? AND coin=?', owner, coin);
          }
      } else if (b.action === 'visible') {
        check(typeof b.value === 'boolean');
        run('UPDATE accounts SET visible=? WHERE handle=?', Number(b.value), owner);
        if (!b.value) {
          run("DELETE FROM items WHERE kind='follow' AND ref IN (SELECT id FROM items WHERE owner=?)", owner);
          run('UPDATE items SET shared=0 WHERE owner=?', owner);
        }
      } else if (b.action === 'follow') {
        check(typeof b.target === 'string' && owner !== b.target && typeof b.value === 'boolean');
        if (b.value) {
          profile(b.target, owner);
          run('INSERT OR IGNORE INTO following VALUES(?,?)', owner, b.target);
        } else run('DELETE FROM following WHERE owner=? AND target=?', owner, b.target);
      } else if (b.action === 'share') {
        check(a.visible && typeof b.value === 'boolean', 'Publish your profile first');
        const r = one('SELECT * FROM items WHERE owner=? AND id=?', owner, b.id);
        check(r && ['investigation', 'paper', 'swap'].includes(r.kind), 'Item unavailable', 404);
        run('UPDATE items SET shared=? WHERE id=?', Number(b.value), b.id);
        if (b.value && !r.shared) {
          for (const { follower } of many('SELECT owner AS follower FROM following WHERE target=?', owner)) {
            entry(
              follower,
              'follow',
              { target: owner, post: b.id, symbol: project(r).symbol },
              { ref: b.id },
            );
          }
        } else if (!b.value) run("DELETE FROM items WHERE kind='follow' AND ref=?", b.id);
      } else if (b.action === 'seen') {
        check(
          Number.isSafeInteger(b.seq) && one('SELECT 1 FROM items WHERE owner=? AND seq=?', owner, b.seq),
        );
        run('UPDATE accounts SET cursor=max(cursor,?) WHERE handle=?', b.seq, owner);
      } else if (b.action === 'dismiss') {
        check(
          run('UPDATE items SET attention=0 WHERE owner=? AND id=?', owner, b.id).changes,
          'Item unavailable',
          404,
        );
      } else check(false);
    });
  }
  function observe(rows, now = Date.now(), only = null) {
    atomic(() => {
      for (const { handle, prefs } of many(
        'SELECT handle,prefs FROM accounts WHERE (? IS NULL OR handle=?)',
        only,
        only,
      )) {
        const p = JSON.parse(prefs);
        if (!p.monitor) continue;
        for (const asset of rows) {
          if (p.assets.length && !p.assets.includes(asset.id)) continue;
          if (!(asset.price > 0 && Number.isFinite(asset.price))) continue;
          const prev = one('SELECT price,at FROM prices WHERE owner=? AND coin=?', handle, asset.id);
          const delta = prev ? Number(((asset.price / prev.price - 1) * 100).toFixed(8)) : 0;
          const trigger = Math.abs(delta) >= p.threshold;
          if (!prev || trigger || now - prev.at >= DAY) {
            run('INSERT OR REPLACE INTO prices VALUES(?,?,?,?)', handle, asset.id, asset.price, now);
            if (trigger)
              entry(
                handle,
                'move',
                {
                  coin: asset.id,
                  symbol: asset.symbol,
                  price: asset.price,
                  from: prev.price,
                  since: prev.at,
                  delta,
                },
                { attention: true },
              );
          }
        }
      }
    });
  }
  return {
    db,
    one,
    many,
    run,
    atomic,
    account,
    session,
    auth,
    entry,
    draftReport,
    saveReport,
    profile,
    home,
    edit,
    observe,
    logout(cookie) {
      const token = /(?:^|;\s*)si_session=([a-f0-9]{64})/.exec(cookie)?.[1];
      if (token) run('DELETE FROM sessions WHERE id=?', hash(token));
    },
  };
}
