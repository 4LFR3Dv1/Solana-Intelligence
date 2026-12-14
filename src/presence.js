import { computed, ref } from 'vue';
import { defaults } from './preferences.js';

export const me = ref(null),
  pane = ref(''),
  visitor = ref(null),
  ready = ref(false);
export const error = ref(''),
  pending = ref(false),
  info = ref(''),
  selected = ref(null),
  copyPost = ref(null);
export const prefs = computed(() => me.value?.prefs ?? defaults());
export const route = globalThis.location?.pathname.match(/^\/@([a-z][a-z0-9_]{2,23})(?:\/([0-9a-f-]+))?\/?$/);
export const target = route?.[1];
export const fresh = computed(() => me.value?.items.filter((r) => r.seq > me.value.cursor) ?? []);
export const attention = computed(() => me.value?.items.filter((r) => r.attention) ?? []);
export const profileLink = (handle, id) => '/@' + handle + (id ? '/' + id : '');
export const usd = (n) =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n < 1 ? 8 : 2 })
    : '—';
export const pct = (n) => (Number.isFinite(n) ? (n >= 0 ? '+' : '') + n.toFixed(2) + '%' : '—');
export const time = (at) =>
  new Date(at).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

async function request(params = '', body) {
  const res = await fetch(
    '/api/space' + params,
    body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-si': 'workspace' },
          body: JSON.stringify({ ...body, actor: me.value?.handle }),
        }
      : { cache: 'no-store' },
  );
  const value = await res.json();
  if (!res.ok) throw new Error(value?.error || 'Please retry');
  return value;
}
let revision = 0;
export async function refreshSpace() {
  const current = ++revision;
  const user = await request();
  if (revision !== current) return;
  if (me.value && me.value.handle !== user?.handle) {
    location.reload();
    return;
  }
  me.value = user;
}
export function open(name = '') {
  error.value = '';
  info.value = '';
  pane.value = name;
}
export async function task(fn) {
  if (pending.value) return;
  pending.value = true;
  error.value = '';
  info.value = '';
  try {
    return await fn();
  } catch (e) {
    error.value = e.message;
  } finally {
    pending.value = false;
  }
}
export async function submit(action, fields = {}) {
  const next = await request('', { ...fields, action });
  if (
    [
      'balances',
      'inventory',
      'challenge',
      'review',
      'offerData',
      'prepareData',
      'analyze',
      'quoteSwap',
      'simulateSwap',
      'indexProfile', 'network',
      'publishService',
      'withdrawService',
      'watchService',
      'revokeWatch',
      'prepareService',
    ].includes(action)
  )
    return next;
  const result = next?.result;
  revision++;
  me.value = next;
  return result;
}
export function save(p) {
  return submit('save', { prefs: p, revision: me.value.revision });
}
export function patchPrefs(changes) {
  return task(() => save({ ...prefs.value, ...changes }));
}
export function research(coin) {
  task(async () => {
    await submit('research', { coin });
    open('profile');
    info.value = 'Market evidence saved privately';
  });
}
export function trade(coin, post = null) {
  selected.value = coin;
  copyPost.value = post;
  open('trade');
}
export async function boot() {
  await task(async () => {
    await refreshSpace();
    if (target) visitor.value = await request('?profile=' + target + (route[2] ? '&item=' + route[2] : ''));
    else if (me.value && /[?&](service=|studio=1)/.test(location.search)) open('network');
    else if (me.value && (fresh.value.length || attention.value.length)) open('activity');
    else if (!me.value) open('setup');
  });
  if (!target && !me.value && !pane.value) pane.value = 'setup';
  ready.value = true;
}
export function shareLink(path) {
  task(async () => {
    await navigator.clipboard.writeText(new URL(path, location.origin).href);
    info.value = 'Link copied';
  });
}
export function updateWidget(id, x, y) {
  return patchPrefs({ positions: { ...prefs.value.positions, [id]: { x, y } } });
}
