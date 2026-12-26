import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate, runTool } from '../tools.js';
import { runAgent } from '../agent.js';

test('calculator', () => {
  assert.equal(calculate({ expression: '2+3*4^2' }).result, 50);
  assert.equal(calculate({ expression: '-(1+1)/4' }).result, -0.5);
  const fib = calculate({ expression: 'exp(1)+exp(1)+exp(2)+exp(3)+exp(5)+exp(8)' }).result;
  assert.ok(Math.abs(fib - [1, 1, 2, 3, 5, 8].reduce((s, n) => s + Math.exp(n), 0)) < 1e-9);
  for (const expression of ['1,000+1', 'alert(1)', '1/0', '2+', '']) assert.throws(() => calculate({ expression }));
});

test('helpful tool errors', async () => {
  await assert.rejects(runTool('get_exchange_rates', { base: 'dollars', quote: 'INR' }), /3-letter/);
  await assert.rejects(runTool('nope', {}), /Available/);
});

test('loop sends the whole history, including tool errors', async (t) => {
  const replies = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a', name: 'calculate', input: { expression: '1,0' } }] },
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'b', name: 'calculate', input: { expression: '10' } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: '10' }] },
  ];
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push(JSON.parse(options.body).messages);
    return Response.json(replies.shift());
  });
  await runAgent({ apiKey: 'k', question: 'q', env: {} });
  assert.deepEqual(sent.map((m) => m.length), [1, 3, 5]);
  assert.equal(sent[1][2].content[0].is_error, true);
});
