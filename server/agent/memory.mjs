import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const DEFAULT_PATH = join(process.cwd(), '.si', 'memory.json');

const memoryPath = () => process.env.SI_MEMORY_PATH || DEFAULT_PATH;

async function readStore() {
  try {
    const data = JSON.parse(await readFile(memoryPath(), 'utf8'));
    return data && typeof data === 'object' ? data : { entries: {} };
  } catch {
    return { entries: {} };
  }
}

async function writeStore(store) {
  const path = memoryPath();
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const payload = JSON.stringify(store, null, 2);
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, payload, { mode: 0o600 });
  try {
    await rename(temp, path);
  } catch {
    await writeFile(path, payload, { mode: 0o600 });
  }
}

/** An event is eligible when its memory entry is older than the cooldown. */
export async function canInvestigate(key, { cooldownMs = 60 * 60_000, now = Date.now() } = {}) {
  if (!key) return false;
  const store = await readStore();
  const entry = store.entries?.[key];
  if (!entry?.investigatedAt) return true;
  const at = Date.parse(entry.investigatedAt);
  return !Number.isFinite(at) || now - at >= cooldownMs;
}

export async function remember(entry) {
  if (!entry?.key) throw new Error('memory_key_required');
  const store = await readStore();
  store.entries = store.entries ?? {};
  const previous = store.entries[entry.key];
  store.entries[entry.key] = {
    ...previous,
    ...entry,
    investigatedAt: entry.investigatedAt ?? new Date().toISOString(),
  };
  store.updatedAt = new Date().toISOString();
  await writeStore(store);
  return store.entries[entry.key];
}

export async function recentMemory(limit = 5) {
  const store = await readStore();
  return Object.values(store.entries ?? {})
    .sort((a, b) => String(b.investigatedAt).localeCompare(String(a.investigatedAt)))
    .slice(0, Math.max(0, limit));
}

export async function memoryEntries() {
  const store = await readStore();
  return Object.values(store.entries ?? {});
}
