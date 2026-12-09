import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextBlockExtractor } from '../server/agent/stream.mjs';

test('streams the first text block content across JSON chunks', () => {
  const document = JSON.stringify({
    schema: 'si.investigation.v1',
    symbol: 'SOL',
    hypothesis: 'This hypothesis must not be streamed.',
    blocks: [
      { id: 'b1', type: 'text', content: 'Hello "world"\nnext line' },
      { id: 'b2', type: 'metric', source_ref: 'obs:market.price' },
    ],
    commands: [],
  });
  const extractor = createTextBlockExtractor();
  let out = '';
  for (let i = 0; i < document.length; i += 7) {
    out += extractor.push(document.slice(i, i + 7));
  }
  assert.equal(out, 'Hello "world"\nnext line');
});

test('emits nothing when no text block is present', () => {
  const extractor = createTextBlockExtractor();
  assert.equal(extractor.push('{"schema":"si.investigation.v1","hypothesis":"only a hypothesis"}'), '');
});
