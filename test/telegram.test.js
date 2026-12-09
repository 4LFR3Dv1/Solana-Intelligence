import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPublication } from '../server/telegram.mjs';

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
