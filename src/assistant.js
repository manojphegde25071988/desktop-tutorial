export const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string", minLength: 1 },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    caveats: { type: "array", items: { type: "string" } }
  },
  required: ["answer", "confidence", "caveats"],
  additionalProperties: false
};

const GEMINI_SCHEMA = {
  type: "OBJECT",
  properties: {
    answer: { type: "STRING" },
    confidence: { type: "NUMBER" },
    caveats: { type: "ARRAY", items: { type: "STRING" } }
  },
  required: ["answer", "confidence", "caveats"],
  propertyOrdering: ["answer", "confidence", "caveats"]
};

export class ResponseValidationError extends Error {
  constructor(message, metrics) {
    super(message);
    this.name = "ResponseValidationError";
    Object.assign(this, metrics);
  }
}

export function validateValue(value, schema = RESPONSE_SCHEMA, path = "$") {
  const errors = [];
  if (schema.type === "object") {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return [`${path} must be an object`];
    }
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path}.${key} is required`);
    }
    for (const [key, childSchema] of Object.entries(schema.properties ?? {})) {
      if (Object.hasOwn(value, key)) {
        errors.push(...validateValue(value[key], childSchema, `${path}.${key}`));
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(schema.properties ?? {}, key)) {
          errors.push(`${path}.${key} is not allowed`);
        }
      }
    }
    return errors;
  }

  if (schema.type === "array") {
    if (!Array.isArray(value)) return [`${path} must be an array`];
    value.forEach((item, index) => {
      errors.push(...validateValue(item, schema.items, `${path}[${index}]`));
    });
    return errors;
  }

  if (schema.type === "string") {
    if (typeof value !== "string") return [`${path} must be a string`];
    if (schema.minLength && value.length < schema.minLength) {
      errors.push(`${path} must contain at least ${schema.minLength} character`);
    }
    return errors;
  }

  if (schema.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return [`${path} must be a finite number`];
    }
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${path} must be at least ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${path} must be at most ${schema.maximum}`);
    }
  }
  return errors;
}

export async function generateValidated({
  provider,
  apiKey,
  model,
  prompt,
  onChunk = () => {},
  onAttemptStart = () => {}
}) {
  const startedAt = Date.now();
  const usage = { inputTokens: 0, outputTokens: 0 };
  let firstResponse = "";
  let firstJsonValid = false;
  let firstErrors = [];

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    onAttemptStart(attempt);
    const attemptPrompt = attempt === 1
      ? prompt
      : `${prompt}\n\nYour previous reply failed JSON validation. Fix it and return only JSON matching this schema: ${JSON.stringify(RESPONSE_SCHEMA)}\nValidation errors: ${firstErrors.join("; ")}\nPrevious reply: ${firstResponse.slice(0, 4000)}`;
    const response = await streamReply({
      provider,
      apiKey,
      model,
      prompt: attemptPrompt,
      onChunk
    });
    firstResponse ||= response.text;
    usage.inputTokens += response.usage.inputTokens;
    usage.outputTokens += response.usage.outputTokens;

    let value;
    try {
      value = JSON.parse(response.text);
      if (attempt === 1) firstJsonValid = true;
    } catch (error) {
      firstErrors = [`Invalid JSON: ${error.message}`];
    }
    if (value !== undefined) {
      const errors = validateValue(value);
      if (errors.length === 0) {
        return {
          value,
          raw: response.text,
          attempts: attempt,
          initialJsonValid: firstJsonValid,
          latencyMs: Date.now() - startedAt,
          usage
        };
      }
      firstErrors = errors;
    }

    if (attempt === 1) continue;
    throw new ResponseValidationError(
      `The reply was still invalid after one retry: ${firstErrors.join("; ")}`,
      {
        attempts: 2,
        initialJsonValid: false,
        latencyMs: Date.now() - startedAt,
        usage,
        firstErrors
      }
    );
  }
  throw new Error("Generation ended unexpectedly.");
}

async function streamReply({ provider, apiKey, model, prompt, onChunk }) {
  if (provider === "gemini") {
    const url = new URL(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent`
    );
    url.searchParams.set("alt", "sse");
    return readSse(await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: GEMINI_SCHEMA
        }
      })
    }), onChunk, (event) => ({
      text: event.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "",
      usage: event.usageMetadata && {
        inputTokens: event.usageMetadata.promptTokenCount ?? 0,
        outputTokens: event.usageMetadata.candidatesTokenCount ?? 0
      }
    }));
  }

  if (provider === "anthropic") {
    return readSse(await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
        "x-api-key": apiKey
      },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        stream: true,
        system: `Return only JSON matching this schema: ${JSON.stringify(RESPONSE_SCHEMA)}`,
        messages: [{ role: "user", content: prompt }]
      })
    }), onChunk, (event) => {
      if (event.type === "error") {
        throw new Error(event.error?.message ?? "Anthropic streaming request failed.");
      }
      return {
        text: event.type === "content_block_delta" && event.delta?.type === "text_delta"
          ? event.delta.text
          : "",
        usage: event.type === "message_start"
          ? { inputTokens: event.message?.usage?.input_tokens ?? 0, outputTokens: 0 }
          : event.type === "message_delta"
            ? { inputTokens: 0, outputTokens: event.usage?.output_tokens ?? 0 }
            : undefined
      };
    });
  }

  throw new Error(`Unsupported provider: ${provider}`);
}

async function readSse(response, onChunk, extract) {
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Provider request failed (${response.status}): ${details}`);
  }
  if (!response.body) throw new Error("Provider returned no streaming response body.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  const usage = { inputTokens: 0, outputTokens: 0 };
  let streamError;

  const consumeLine = (line) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    const event = JSON.parse(data);
    const extracted = extract(event);
    if (extracted.text) {
      text += extracted.text;
      onChunk(extracted.text);
    }
    if (extracted.usage) {
      usage.inputTokens = extracted.usage.inputTokens ?? usage.inputTokens;
      usage.outputTokens = extracted.usage.outputTokens ?? usage.outputTokens;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) consumeLine(line);
      if (done) break;
    }
    if (buffer) consumeLine(buffer);
  } catch (error) {
    streamError = error;
  } finally {
    reader.releaseLock();
  }

  if (streamError) throw streamError;
  return { text, usage };
}
