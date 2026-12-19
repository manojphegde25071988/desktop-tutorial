import { validate } from "./schema.js";
import { streamComplete } from "./providers.js";
import { SYSTEM_PROMPT, buildUserPrompt, buildRetryPrompt } from "./prompts.js";

// Parse the reply as JSON, tolerating a stray markdown fence.
export function parseReply(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return { parsed: JSON.parse(cleaned), errors: [] };
  } catch (e) {
    return { parsed: undefined, errors: [`invalid JSON: ${e.message}`] };
  }
}

// Stream a reply, validate it, and retry up to maxRetries times with the
// validation errors included in the prompt.
export async function runWithValidation({
  provider,
  model,
  apiKey,
  input,
  schema,
  maxRetries = 1,
  onAttempt,
  onDelta,
  signal,
}) {
  const basePrompt = buildUserPrompt(input, schema);
  let prompt = basePrompt;
  const attempts = [];
  const usage = { inputTokens: 0, outputTokens: 0 };
  let latencyMs = 0;

  for (let n = 1; n <= maxRetries + 1; n++) {
    onAttempt?.(n);
    const reply = await streamComplete({
      provider,
      model,
      apiKey,
      system: SYSTEM_PROMPT,
      user: prompt,
      signal,
      onDelta: (delta) => onDelta?.(delta, n),
    });

    usage.inputTokens += reply.usage.inputTokens;
    usage.outputTokens += reply.usage.outputTokens;
    latencyMs += reply.latencyMs;

    const { parsed, errors: parseErrors } = parseReply(reply.text);
    const errors = parseErrors.length ? parseErrors : validate(parsed, schema);
    attempts.push({ text: reply.text, errors, latencyMs: reply.latencyMs, firstTokenMs: reply.firstTokenMs });

    if (errors.length === 0) {
      return { ok: true, value: parsed, attempts, usage, latencyMs };
    }
    prompt = buildRetryPrompt(basePrompt, reply.text, errors);
  }

  return { ok: false, value: undefined, attempts, usage, latencyMs };
}
