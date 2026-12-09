import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSse, responseText, terminalResponse } from '../server/agent.mjs';

test('parses a completed Responses SSE stream', () => {
  const raw = [
    'data: {"type":"response.created","response":{"id":"resp_1"}}',
    '',
    'data: {"type":"response.completed","response":{"id":"resp_1","status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"OK"}]}],"usage":{"input_tokens":1,"output_tokens":1}}}',
    '',
  ].join('\n');

  const frames = parseSse(raw);
  const terminal = terminalResponse(frames);

  assert.equal(terminal.type, 'response.completed');
  assert.equal(terminal.response.status, 'completed');
  assert.equal(responseText(terminal.response), 'OK');
  assert.equal(terminal.response.usage.output_tokens, 1);
});

test('returns null when the stream has no terminal event', () => {
  const frames = parseSse('data: {"type":"response.created"}');
  assert.equal(terminalResponse(frames), null);
});

test('ignores keepalive and malformed data lines', () => {
  const frames = parseSse(['data: keepalive', 'data: {"type":"response.created"}', ''].join('\n'));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].type, 'response.created');
});
