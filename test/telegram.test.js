import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPublication } from '../server/telegram.mjs';
import { briefing, claim } from '../server/community.mjs';
import { DatabaseSync } from 'node:sqlite';

test('global feed only quotes fresh public data', () => {
  const now = Date.now();
  const rows = ['SOL', 'JUP', 'BONK'].map((symbol, i) => ({
    symbol,
    id: i ? symbol : 'solana',
    observedAt: new Date(now).toISOString(),
    price: 0.0000123,
    volume24h: 5000,
    change1h: i === 1 ? -4 : 1,
    change24h: 3,
    private: 'SECRET',
  }));
  assert.match(briefing(rows, now), /JUP.*-4.00%/);
  assert.match(briefing(rows, now), /SOL benchmark/);
  assert.doesNotMatch(briefing(rows, now), /SECRET/);
  assert.equal(briefing(rows, now + 900000), null);
  assert.equal(briefing(rows.slice(1), now), null);
});
test('reserve once an hour even when a send times out', () => {
  const db = new DatabaseSync(':memory:');
  assert.ok(claim(db, '-42', 0));
  assert.equal(claim(db, '-42', 3599999), false);
  assert.ok(claim(db, '-42', 3600000));
  db.close();
});

const event = {
  id: 'evt_ENA_volume_surge',
  symbol: 'ENA',
  type: 'volume_surge',
  magnitude: 2.41,
  quality: 0.5,
};

const finding = {
  runId: 'auto_abc123',
  document: {
    symbol: 'ENA',
    hypothesis: 'Participation is above the recent average without a directional conclusion.',
    blocks: [
      { id: 'b1', type: 'text', content: 'Participation is above the recent average.' },
      { id: 'b2', type: 'metric', label: 'RVOL', unit: 'x', value: 2.41 },
      { id: 'b3', type: 'metric', label: '24h change', unit: '%', value: 5.2 },
    ],
  },
};

test('formats a real publication without advice', () => {
  const text = formatPublication(finding, event);
  assert.match(text, /XENOS/);
  assert.match(text, /ENA/);
  assert.match(text, /VOLUME SURGE/);
  assert.match(text, /2\.41/);
  assert.match(text, /Participation/);
  assert.match(text, /auto_abc123/);
  assert.match(text, /not trading advice/);
  assert.doesNotMatch(text, /buy|sell|target/i);
});
