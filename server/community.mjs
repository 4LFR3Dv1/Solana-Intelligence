import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';

const hour = 3600000;
const money = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 });
const pct = (n) => (n > 0 ? '+' : '') + n.toFixed(2) + '%';

export function briefing(rows, now = Date.now()) {
  const fresh = rows.filter(
    (a) =>
      /^[A-Z0-9]{1,14}$/.test(a.symbol) &&
      [a.price, a.change24h, a.change1h, a.volume24h].every(Number.isFinite) &&
      a.price > 0 &&
      a.volume24h > 0 &&
      Date.parse(a.observedAt) <= now &&
      now - Date.parse(a.observedAt) < 15 * 60000,
  );
  if (fresh.length < 3) return null;
  const active = [...fresh].sort((a, b) => Math.abs(b.change1h) - Math.abs(a.change1h))[0];
  const sol = fresh.find((a) => a.id === 'solana');
  const line = (a) =>
    a.symbol +
    '  $' +
    money.format(a.price) +
    '   ·   1h ' +
    pct(a.change1h) +
    '   ·   24h ' +
    pct(a.change24h);
  const up = fresh.filter((a) => a.change1h > 0).length;
  return [
    'Xenos  ·  Solana market pulse',
    up + ' of ' + fresh.length + ' tracked assets rose in the last hour.',
    'Largest hourly move\n' + line(active),
    sol && sol !== active ? 'SOL benchmark\n' + line(sol) : null,
    'CoinGecko  ·  ' + new Date(active.observedAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    'https://app.solanaintelligence.pro/',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function claim(db, id, now) {
  db.exec('CREATE TABLE IF NOT EXISTS pulses (chat TEXT PRIMARY KEY, ts INTEGER NOT NULL)');
  return (
    db
      .prepare('INSERT INTO pulses VALUES (?,?) ON CONFLICT(chat) DO UPDATE SET ts=excluded.ts WHERE ts<=?')
      .run(id, now, now - hour).changes === 1
  );
}
let invite = null;
export const communityStatus = () => ({ invite });
export function startCommunity(markets) {
  if (process.env.RAILWAY_ENVIRONMENT_NAME !== 'production') return;
  const {
    SI_COMMUNITY_TOKEN: token,
    SI_COMMUNITY_CHAT: id,
    SI_COMMUNITY_INVITE: url,
    SI_SPACE_DB: path,
  } = process.env;
  if (!token || !/^-[1-9]\d+$/.test(id || '') || path === ':memory:') return;
  const dir = dirname(path || '.si/private/workspaces.sqlite');
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'community.sqlite'));
  db.exec('PRAGMA busy_timeout=3000');
  async function call(method, body = {}) {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    const data = await response.json();
    if (!data.ok) throw Error(method);
    return data.result;
  }
  let busy = false;
  async function cycle() {
    if (busy) return;
    busy = true;
    try {
      const me = await call('getMe');
      if (me.username !== 'solanaintelligence_bot') throw Error('bot');
      const chat = await call('getChat', { chat_id: id });
      if (!['group', 'supergroup'].includes(chat.type) || String(chat.id) !== id) throw Error('group');
      const member = await call('getChatMember', { chat_id: id, user_id: me.id });
      if (
        !(
          member.status === 'administrator' ||
          (member.status === 'member' && chat.permissions?.can_send_messages !== false)
        )
      )
        throw Error('membership');
      invite = /^https:\/\/t\.me\/(?:\+[\w-]{10,}|[a-zA-Z]\w{4,31})$/.test(url || '') ? url : null;
      const text = briefing(await markets());
      if (text && claim(db, id, Date.now())) {
        await call('sendMessage', {
          chat_id: id,
          text,
          disable_notification: true,
          link_preview_options: { is_disabled: true },
        });
        console.info('Xenos community pulse delivered');
      }
    } catch (error) {
      if (['membership', 'group', 'bot'].includes(error.message)) invite = null;
      console.warn('Xenos community pulse unavailable');
    } finally {
      busy = false;
    }
  }
  setInterval(cycle, 300000).unref();
  void cycle();
}
