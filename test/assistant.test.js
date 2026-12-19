import test from "node:test";
import assert from "node:assert/strict";
import {
  RESPONSE_SCHEMA,
  generateValidated,
  validateValue
} from "../src/assistant.js";

test("accepts a complete reply matching the schema", () => {
  assert.deepEqual(validateValue({
    answer: "A clear answer",
    confidence: 0.8,
    caveats: []
  }, RESPONSE_SCHEMA), []);
});

test("rejects missing fields, wrong types, out-of-range confidence, and extra fields", () => {
  assert.deepEqual(validateValue({
    answer: "",
    confidence: 1.2,
    caveats: [false],
    extra: true
  }), [
    "$.answer must contain at least 1 character",
    "$.confidence must be at most 1",
    "$.caveats[0] must be a string",
    "$.extra is not allowed"
  ]);
});

test("rejects non-object JSON values", () => {
  assert.deepEqual(validateValue(null), ["$ must be an object"]);
});

test("retries invalid JSON once and includes the validation error", async () => {
  const originalFetch = globalThis.fetch;
  const prompts = [];
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls += 1;
    prompts.push(JSON.parse(options.body).contents[0].parts[0].text);
    const reply = calls === 1
      ? { answer: "uncertain", confidence: 1.4, caveats: [] }
      : { answer: "corrected", confidence: 0.9, caveats: [] };
    const stream = `data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 8 }
    })}\n\n`;
    return new Response(stream, { headers: { "content-type": "text/event-stream" } });
  };

  try {
    const result = await generateValidated({
      provider: "gemini",
      apiKey: "test-key",
      model: "test-model",
      prompt: "Return an answer."
    });
    assert.equal(calls, 2);
    assert.equal(result.attempts, 2);
    assert.equal(result.initialJsonValid, true);
    assert.equal(result.value.answer, "corrected");
    assert.match(prompts[1], /Validation errors: \$\.confidence must be at most 1/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("retries a syntax error and includes the parse error", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let retryPrompt = "";
  globalThis.fetch = async (_url, options) => {
    calls += 1;
    if (calls === 2) retryPrompt = JSON.parse(options.body).contents[0].parts[0].text;
    const text = calls === 1
      ? "not JSON"
      : JSON.stringify({ answer: "fixed", confidence: 0.7, caveats: [] });
    const stream = `data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }]
    })}\n\n`;
    return new Response(stream, { headers: { "content-type": "text/event-stream" } });
  };

  try {
    const result = await generateValidated({
      provider: "gemini",
      apiKey: "test-key",
      model: "test-model",
      prompt: "Return an answer."
    });
    assert.equal(calls, 2);
    assert.equal(result.initialJsonValid, false);
    assert.match(retryPrompt, /Validation errors: Invalid JSON:/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
