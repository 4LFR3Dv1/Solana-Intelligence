import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canInvestigate, remember, recentMemory } from '../server/agent/memory.mjs';

const dir = await mkdtemp(join(tmpdir(), 'si-memory-'));
process.env.SI_MEMORY_PATH = join(dir, 'memory.json');

test.after(async () => {
  await rm(dir, { recursive: true, force: true });
});

test('starts eligible and records an investigation', async () => {
  const key = 'evt_ENA_volume_surge';
  assert.equal(await canInvestigate(key, { cooldownMs: 60_000 }), true);
  await remember({
    key,
    symbol: 'ENA',
    type: 'volume_surge',
    quality: 0.42,
    runId: 'auto_abc',
    status: 'completed',
    hypothesis: 'Volume is above the recent average.',
    investigatedAt: '2026-12-09T12:00:00Z',
  });
  assert.equal(await canInvestigate(key, { cooldownMs: 60_000, now: Date.parse('2026-12-09T12:00:30Z') }), false);
  assert.equal(await canInvestigate(key, { cooldownMs: 60_000, now: Date.parse('2026-12-09T12:02:00Z') }), true);
});

test('keeps the most recent memory first', async () => {
  await remember({ key: 'evt_STRK_momentum', symbol: 'STRK', type: 'momentum', status: 'completed', investigatedAt: '2026-12-09T12:05:00Z' });
  const recent = await recentMemory(2);
  assert.equal(recent[0].key, 'evt_STRK_momentum');
  assert.equal(recent.length, 2);
});
