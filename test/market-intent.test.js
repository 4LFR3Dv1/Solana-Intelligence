import test from 'node:test';
import assert from 'node:assert/strict';
import { isMarketQuestion } from '../src/market-intent.js';
import { findAssetSymbol } from '../src/symbols.js';

const assets = [
  { symbol: 'SOL', name: 'Solana' },
  { symbol: 'MET', name: 'Meteora' },
];

test('detects market-wide questions that name no asset', () => {
  assert.equal(isMarketQuestion('Summarise the market in 3 bullets', null), true);
  assert.equal(isMarketQuestion("What's trending that I don't hold?", null), true);
  assert.equal(isMarketQuestion('What is the breadth right now?', null), true);
  assert.equal(isMarketQuestion('How is Meteora going?', findAssetSymbol('How is Meteora going?', assets)), false);
  assert.equal(isMarketQuestion('How is Solana going?', findAssetSymbol('How is Solana going?', assets)), false);
});

test('findAssetSymbol returns null when the message names nothing', () => {
  assert.equal(findAssetSymbol('Summarise the market in 3 bullets', assets), null);
  assert.equal(findAssetSymbol('Meteora', assets), 'MET');
  assert.equal(findAssetSymbol('Solana', assets), 'SOL');
});
