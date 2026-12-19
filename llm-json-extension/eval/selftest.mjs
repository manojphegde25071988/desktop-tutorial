// Offline self-test: mocks fetch to return streamed replies, so the streaming
// parser, schema validation, and the retry-with-error path run without network.
// Run with: npm test

import assert from "node:assert/strict";
import { runWithValidation } from "../shared/pipeline.js";
import { validate } from "../shared/schema.js";
import { TASK_SCHEMA } from "../shared/default-schema.js";

// 1. Schema checks
assert.deepEqual(validate({ title: "a", priority: "high", due_date: null, tags: [] }, TASK_SCHEMA), []);
assert.ok(validate({ title: "a", priority: "urgent", due_date: null, tags: [] }, TASK_SCHEMA).length > 0);
assert.ok(validate({ title: "a", priority: "low", tags: [] }, TASK_SCHEMA).some((e) => e.includes("due_date")));
assert.ok(validate({ title: "a", priority: "low", due_date: null, tags: [], extra: 1 }, TASK_SCHEMA).length > 0);

// 2. Streaming + retry, for both providers
const GOOD = '{"title":"Pay rent","priority":"high","due_date":"2027-01-01","tags":["home"]}';
const BAD = '{"title":"Pay rent","priority":"urgent","due_date":null,"tags":[]}';

let replies = [];
let requestBodies = [];
globalThis.fetch = async (url, init) => {
  requestBodies.push(init.body);
  const text = replies.shift();
  const body = url.includes("anthropic") ? anthropicSSE(text) : geminiSSE(text);
  return new Response(body, { status: 200 });
};

for (const provider of ["gemini", "anthropic"]) {
  replies = [BAD, GOOD];
  requestBodies = [];
  const streamed = [];
  const r = await runWithValidation({
    provider, model: "test-model", apiKey: "test-key", input: "Pay rent by 2027-01-01, high priority, tag home",
    schema: TASK_SCHEMA, maxRetries: 1, onDelta: (d) => streamed.push(d),
  });
  assert.equal(r.ok, true, `${provider}: should succeed on retry`);
  assert.equal(r.attempts.length, 2, `${provider}: should make two attempts`);
  assert.ok(r.attempts[0].errors.some((e) => e.includes("must be one of")), `${provider}: first attempt error`);
  assert.ok(requestBodies[1].includes("must be one of"), `${provider}: retry prompt must include the error`);
  assert.deepEqual(r.value, JSON.parse(GOOD));
  assert.ok(streamed.length > 1, `${provider}: deltas should arrive in chunks`);
  assert.equal(streamed.join(""), BAD + GOOD, `${provider}: streamed text should match both replies`);
  console.log(`ok - ${provider}: streams, validates, retries once with the error`);
}

// 3. Gives up after one retry
for (const provider of ["gemini", "anthropic"]) {
  replies = [BAD, BAD];
  const r = await runWithValidation({
    provider, model: "test-model", apiKey: "k", input: "x", schema: TASK_SCHEMA, maxRetries: 1,
  });
  assert.equal(r.ok, false);
  assert.equal(r.attempts.length, 2);
  console.log(`ok - ${provider}: reports failure after one retry`);
}

console.log("All offline checks passed.");

// ---- stream builders ----

function chunks(text, size = 12) {
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

function geminiSSE(text) {
  const events = chunks(text).map(
    (c) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: c }] } }] })}\n\n`
  );
  events.push(`data: ${JSON.stringify({ usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40 } })}\n\n`);
  return streamOf(events.join(""));
}

function anthropicSSE(text) {
  const events = [
    `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { usage: { input_tokens: 120 } } })}\n\n`,
    ...chunks(text).map(
      (c) =>
        `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: c } })}\n\n`
    ),
    `event: message_delta\ndata: ${JSON.stringify({ type: "message_delta", usage: { output_tokens: 40 } })}\n\n`,
    `event: message_stop\ndata: ${JSON.stringify({ type: "message_stop" })}\n\n`,
  ];
  return streamOf(events.join(""));
}

function streamOf(s) {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(s));
      controller.close();
    },
  });
}
