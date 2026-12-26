import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchFields, validate } from '../haiku.js';

const sse = (text, stop = 'end_turn') => new Response([
  { type: 'message_start', message: { usage: { input_tokens: 10 } } },
  ...[...text].map((c) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: c } })),
  { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 5 } },
].map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''));

const fake = (t, ...replies) => t.mock.method(globalThis, 'fetch', async () => replies.shift());
const ask = () => matchFields({ apiKey: 'k', fields: ['Surname'], answers: ['Last name'] });

test('streams a valid reply', async (t) => {
  fake(t, sse('{"matches":[{"field":0,"answer":0}]}'));
  const result = await ask();
  assert.equal(result.attempts, 1);
  assert.deepEqual(result.usage, { input: 10, output: 5 });
});

test('retries once and includes the error', async (t) => {
  const mock = fake(t, sse('{"matches":[{"field":7,"answer":0}]}'), sse('{"matches":[]}'));
  assert.equal((await ask()).attempts, 2);
  assert.match(JSON.parse(mock.mock.calls[1].arguments[1].body).messages[2].content, /field must be an integer/);
});

test('gives up after one retry', async (t) => {
  const mock = fake(t, sse('nope'), sse('nope'));
  await assert.rejects(ask, /still invalid/);
  assert.equal(mock.mock.callCount(), 2);
});

test('rejects a cut-off reply', async (t) => {
  fake(t, sse('{', 'max_tokens'));
  await assert.rejects(ask, /stopped early/);
});

test('rejects extra properties', () => {
  assert.notDeepEqual(validate({ matches: [], note: 1 }, 1, 1), []);
});
