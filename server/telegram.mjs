import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const TOKEN = process.env.SI_TELEGRAM_BOT_TOKEN || '';
const DEFAULT_STORE = join(process.cwd(), '.si', 'telegram.json');
const storePath = () => process.env.SI_TELEGRAM_STORE || DEFAULT_STORE;

const state = {
  me: null,
  subscribers: new Map(),
  offset: 0,
  started: false,
  polling: false,
  error: null,
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function api(method, payload = {}, timeoutMs = 35_000) {
  const response = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    throw new Error(body?.description || `telegram_${response.status}`);
  }
  return body.result;
}

async function loadStore() {
  try {
    const data = JSON.parse(await readFile(storePath(), 'utf8'));
    state.offset = Number(data.offset) || 0;
    state.subscribers = new Map((data.subscribers ?? []).map(subscriber => [String(subscriber.id), subscriber]));
  } catch {
    state.subscribers = new Map();
  }
}

async function saveStore() {
  const path = storePath();
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify({
    offset: state.offset,
    subscribers: [...state.subscribers.values()],
  }, null, 2), { mode: 0o600 });
}

function labelFor(event) {
  const type = event?.type === 'volume_surge' ? 'VOLUME SURGE'
    : event?.type === 'momentum' ? 'MOMENTUM'
      : event?.type === 'liquidity_shift' ? 'LIQUIDITY SHIFT'
        : 'RECOGNITION';
  return `${event?.symbol ?? '--'} · ${type}`;
}

function magnitudeFor(event) {
  if (!event || !Number.isFinite(event.magnitude)) return '';
  if (event.type === 'volume_surge') return `${event.magnitude.toFixed(2)}×`;
  return `${event.magnitude.toFixed(2)}%`;
}

function formatMetric(block) {
  if (!block || typeof block.value !== 'number') return '';
  if (block.unit === 'USD') {
    return block.value >= 1e9 ? `$${(block.value / 1e9).toFixed(2)}B`
      : block.value >= 1e6 ? `$${(block.value / 1e6).toFixed(1)}M`
        : `$${block.value.toFixed(2)}`;
  }
  if (block.unit === '%') return `${block.value.toFixed(2)}%`;
  if (block.unit === 'x') return `${block.value.toFixed(2)}×`;
  return String(block.value);
}

export function formatPublication(finding, event) {
  const document = finding?.document ?? {};
  const hypothesis = String(document.hypothesis ?? '').trim();
  const metrics = (document.blocks ?? [])
    .filter(block => block.type === 'metric')
    .slice(0, 4)
    .map(block => `${block.label}: ${formatMetric(block)}`)
    .filter(Boolean)
    .join(' · ');
  return [
    'XENOS · RECOGNITION',
    `${labelFor(event)} ${magnitudeFor(event)}`.trim(),
    hypothesis || 'The frozen observation was compiled for this recognition.',
    metrics,
    `run ${finding?.runId ?? document.symbol ?? '--'}`,
    'Observation and evidence, not trading advice.',
  ].filter(Boolean).join('\n\n').slice(0, 3900);
}

async function sendMessage(chatId, text) {
  return api('sendMessage', {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
}

async function handleUpdate(update) {
  const message = update?.message;
  const chat = message?.chat;
  const text = typeof message?.text === 'string' ? message.text.trim() : '';
  if (!chat?.id || !text) return;
  const id = String(chat.id);
  const command = text.split(/\s+/)[0].toLowerCase();

  if (command === '/start') {
    state.subscribers.set(id, {
      id,
      username: chat.username ?? null,
      name: [chat.first_name, chat.last_name].filter(Boolean).join(' ') || 'observer',
      joinedAt: state.subscribers.get(id)?.joinedAt ?? new Date().toISOString(),
    });
    await sendMessage(chat.id, [
      'XENOS connected.',
      'Autonomous market findings from Solana Intelligence will arrive here.',
      'Send /stop to disconnect.',
    ].join('\n'));
    await saveStore();
    return;
  }

  if (command === '/stop') {
    state.subscribers.delete(id);
    await sendMessage(chat.id, 'XENOS disconnected. Send /start to reconnect.');
    await saveStore();
    return;
  }

  if (command === '/status') {
    await sendMessage(chat.id, `XENOS · ${state.subscribers.size} connected observer${state.subscribers.size === 1 ? '' : 's'} · send /stop to disconnect.`);
    return;
  }

  await sendMessage(chat.id, 'Send /start to receive Xenos autonomous findings.');
}

async function pollLoop() {
  if (state.polling) return;
  state.polling = true;
  while (TOKEN) {
    try {
      const updates = await api('getUpdates', {
        offset: state.offset,
        timeout: 25,
        allowed_updates: ['message'],
      }, 40_000);
      for (const update of updates ?? []) {
        state.offset = Math.max(state.offset, (update.update_id ?? 0) + 1);
        await handleUpdate(update).catch(() => {});
      }
      state.error = null;
      if (updates?.length) await saveStore();
    } catch (error) {
      state.error = String(error?.message ?? error).slice(0, 200);
      await sleep(5000);
    }
  }
  state.polling = false;
}

export async function startTelegram() {
  if (!TOKEN) return telegramStatus();
  if (state.started) return telegramStatus();
  state.started = true;
  try {
    await loadStore();
    state.me = await api('getMe');
    void pollLoop();
  } catch (error) {
    state.started = false;
    state.error = String(error?.message ?? error).slice(0, 200);
  }
  return telegramStatus();
}

export function telegramStatus() {
  return {
    configured: Boolean(TOKEN),
    botUsername: state.me?.username ?? null,
    subscribers: state.subscribers.size,
    polling: state.polling,
    error: state.error,
  };
}

/** Broadcast one compiled finding to every chat that sent /start. */
export async function publishPublication(finding, event) {
  if (!TOKEN) {
    return { configured: false, sent: 0, failed: 0, total: 0, reason: 'telegram_unconfigured' };
  }
  await startTelegram();
  const subscribers = [...state.subscribers.values()];
  if (!subscribers.length) {
    return {
      configured: true,
      sent: 0,
      failed: 0,
      total: 0,
      reason: 'no_subscribers',
      botUsername: state.me?.username ?? null,
    };
  }
  const text = formatPublication(finding, event);
  const results = await Promise.allSettled(subscribers.map(subscriber => sendMessage(subscriber.id, text)));
  const sent = results.filter(result => result.status === 'fulfilled').length;
  return {
    configured: true,
    sent,
    failed: results.length - sent,
    total: results.length,
    reason: sent ? 'published' : 'publish_failed',
    botUsername: state.me?.username ?? null,
  };
}
