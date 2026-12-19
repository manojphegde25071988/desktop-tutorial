// Provider adapters. Both stream Server-Sent Events and return the full text
// plus token usage. Works in the extension service worker and in Node 18+.

export function buildRequest({ provider, model, apiKey, system, user }) {
  if (provider === "gemini") {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0 },
        }),
      },
    };
  }
  if (provider === "anthropic") {
    return {
      url: "https://api.anthropic.com/v1/messages",
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          temperature: 0,
          stream: true,
          system,
          messages: [{ role: "user", content: user }],
        }),
      },
    };
  }
  throw new Error(`Unknown provider: ${provider}`);
}

export async function streamComplete({ provider, model, apiKey, system, user, onDelta, signal }) {
  const { url, init } = buildRequest({ provider, model, apiKey, system, user });
  const started = performance.now();
  const res = await fetch(url, { ...init, signal });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`${provider} HTTP ${res.status}: ${detail.slice(0, 300)}`);
  }

  const state = { text: "", usage: { inputTokens: 0, outputTokens: 0 }, firstTokenMs: null };

  const handle = (line) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let evt;
    try {
      evt = JSON.parse(data);
    } catch {
      return;
    }
    const delta = extractDelta(provider, evt, state.usage);
    if (delta) {
      if (state.firstTokenMs === null) state.firstTokenMs = performance.now() - started;
      state.text += delta;
      onDelta?.(delta);
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      handle(buf.slice(0, nl).trim());
      buf = buf.slice(nl + 1);
    }
  }
  buf += decoder.decode();
  if (buf.trim()) handle(buf.trim());

  return {
    text: state.text,
    usage: state.usage,
    latencyMs: performance.now() - started,
    firstTokenMs: state.firstTokenMs,
  };
}

function extractDelta(provider, evt, usage) {
  if (provider === "gemini") {
    if (evt.usageMetadata) {
      usage.inputTokens = evt.usageMetadata.promptTokenCount ?? usage.inputTokens;
      usage.outputTokens = evt.usageMetadata.candidatesTokenCount ?? usage.outputTokens;
    }
    const parts = evt.candidates?.[0]?.content?.parts ?? [];
    return parts.map((p) => p.text ?? "").join("");
  }
  // Anthropic
  if (evt.type === "message_start") usage.inputTokens = evt.message?.usage?.input_tokens ?? 0;
  if (evt.type === "message_delta") usage.outputTokens = evt.usage?.output_tokens ?? usage.outputTokens;
  if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") return evt.delta.text;
  return "";
}
