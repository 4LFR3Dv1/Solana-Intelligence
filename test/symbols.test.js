import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAssetSymbol } from '../src/symbols.js';

const assets = [
  { symbol: 'SOL', name: 'Solana', score: 8 },
  { symbol: 'MET', name: 'Meteora', score: 5.5 },
  { symbol: 'JTO', name: 'Jito', score: 5 },
  { symbol: 'JITOSOL', name: 'Jito Staked SOL', score: 4 },
  { symbol: 'JUP', name: 'Jupiter', score: 5 },
  { symbol: 'JUPSOL', name: 'Jupiter Staked SOL', score: 4 },
  { symbol: 'TRUMP', name: 'Official Trump', score: 4 },
  { symbol: 'WIF', name: 'dogwifhat', score: 4 },
];

test('resolves an asset name even when another asset is focused', () => {
  assert.equal(resolveAssetSymbol('How is Meteora going?', assets, 'SOL'), 'MET');
  assert.equal(resolveAssetSymbol('How is Meteora going ?', assets, 'SOL'), 'MET');
  assert.equal(resolveAssetSymbol('meteora volume looks quiet', assets, 'SOL'), 'MET');
});

test('resolves symbols, names and exact messages', () => {
  assert.equal(resolveAssetSymbol('How is SOL going?', assets, 'MET'), 'SOL');
  assert.equal(resolveAssetSymbol('How is Solana going?', assets, 'MET'), 'SOL');
  assert.equal(resolveAssetSymbol('How is MET going?', assets, 'SOL'), 'MET');
  assert.equal(resolveAssetSymbol('Meteora', assets, 'SOL'), 'MET');
  assert.equal(resolveAssetSymbol('How is Trump going?', assets, 'SOL'), 'TRUMP');
  assert.equal(resolveAssetSymbol('How is dogwifhat going?', assets, 'SOL'), 'WIF');
});

test('the most specific name wins over a shorter prefix', () => {
  assert.equal(resolveAssetSymbol('How is Jito Staked SOL going?', assets, 'JUP'), 'JITOSOL');
  assert.equal(resolveAssetSymbol('How is Jito going?', assets, 'SOL'), 'JTO');
  assert.equal(resolveAssetSymbol('How is Jupiter Staked SOL going?', assets, 'SOL'), 'JUPSOL');
  assert.equal(resolveAssetSymbol('How is Jupiter going?', assets, 'SOL'), 'JUP');
});

test('falls back to focus only when nothing is named', () => {
  assert.equal(resolveAssetSymbol('How is the market?', assets, 'MET'), 'MET');
  assert.equal(resolveAssetSymbol('How is the market?', assets), 'SOL');
  assert.equal(resolveAssetSymbol('', [], 'SOL'), 'SOL');
});
