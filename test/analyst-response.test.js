import test from 'node:test';
import assert from 'node:assert/strict';
import { analystResponse } from '../server/analyst-response.mjs';
import { marketReading } from '../server/agent/chat.mjs';

test('a quiet market has a grounded reading without a model', () => {
  const reading = marketReading({ symbol: 'SOL', market: { change24h: 0.16, rvol: 0.51 } }, 'Why?');
  assert.match(reading, /edged up.*below.*cannot establish/);
  assert.doesNotMatch(marketReading({ market: {} }, ''), /below|rose|fell/);
});

test('analyst delivery keeps facts and strips internal execution details', () => {
  const result = analystResponse({
    runId: 'private', model: 'private', principal: 'private',
    observation: { trace: ['private'], market: { price: 58, debug: 'private' } },
    document: { symbol: 'SOL', fetchedAt: 'now', observationId: 'private',
      blocks: [{ type: 'metric', value: 58, source_ref: 'private', source: '/coins/markets' }] }
  });
  assert.doesNotMatch(JSON.stringify(result), /private|coins\/markets/);
  assert.equal(result.document.blocks[0].source, 'CoinGecko');
  assert.equal(result.observation.market.price, 58);
});
