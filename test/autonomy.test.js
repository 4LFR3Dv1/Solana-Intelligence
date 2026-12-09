import test from 'node:test';
import assert from 'node:assert/strict';
import { pickCandidate } from '../server/agent/autonomy.mjs';

const events = [
  { id: 'evt_ENA_volume_surge', symbol: 'ENA', type: 'volume_surge', quality: 0.42, lastSeen: '2026-12-09T12:00:00Z' },
  { id: 'evt_STRK_momentum', symbol: 'STRK', type: 'momentum', quality: 0.91, lastSeen: '2026-12-09T12:00:00Z' },
  { id: 'evt_BAT_momentum', symbol: 'BAT', type: 'momentum', quality: 0.31, lastSeen: '2026-12-09T12:00:00Z' },
  { id: 'evt_WIF_volume_surge', symbol: 'WIF', type: 'volume_surge', quality: 0.12, lastSeen: '2026-12-09T12:00:00Z' },
];

test('picks the highest-quality real event above the floor', () => {
  assert.equal(pickCandidate(events, { minQuality: 0.25 }).id, 'evt_STRK_momentum');
});

test('respects the quality floor', () => {
  assert.equal(pickCandidate(events, { minQuality: 0.95 }), null);
  assert.equal(pickCandidate([], { minQuality: 0.25 }), null);
});

test('uses recency to break quality ties', () => {
  const tied = [
    { id: 'old', quality: 0.5, lastSeen: '2026-12-09T11:00:00Z' },
    { id: 'new', quality: 0.5, lastSeen: '2026-12-09T12:00:00Z' },
  ];
  assert.equal(pickCandidate(tied).id, 'new');
});
