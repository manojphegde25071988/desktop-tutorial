const el = (id) => document.getElementById(id);
const DEFAULT_MODELS = { gemini: "gemini-2.5-flash", anthropic: "claude-haiku-5-5" };
const port = chrome.runtime.connect({ name: "llm" });

async function loadSettings() {
  const { settings = {} } = await chrome.storage.local.get("settings");
  el("provider").value = settings.provider ?? "gemini";
  el("model").value = settings.model ?? DEFAULT_MODELS[el("provider").value];
  el("key").value = settings.keys?.[el("provider").value] ?? "";
}

el("provider").addEventListener("change", async () => {
  const provider = el("provider").value;
  const { settings = {} } = await chrome.storage.local.get("settings");
  el("model").value = DEFAULT_MODELS[provider];
  el("key").value = settings.keys?.[provider] ?? "";
});

el("save").addEventListener("click", async () => {
  const { settings = {} } = await chrome.storage.local.get("settings");
  const provider = el("provider").value;
  settings.provider = provider;
  settings.model = el("model").value.trim();
  settings.keys = { ...(settings.keys ?? {}), [provider]: el("key").value.trim() };
  await chrome.storage.local.set({ settings });
  el("status").textContent = "Saved.";
});

el("run").addEventListener("click", () => {
  el("stream").textContent = "";
  el("result").textContent = "";
  el("metrics").textContent = "";
  el("status").textContent = "Attempt 1: streaming…";
  port.postMessage({
    type: "run",
    provider: el("provider").value,
    model: el("model").value.trim(),
    input: el("input").value,
  });
});

port.onMessage.addListener((msg) => {
  switch (msg.type) {
    case "attempt":
      if (msg.n > 1) {
        el("stream").textContent += "\n--- retry with validation errors ---\n";
        el("status").textContent = `Attempt ${msg.n}: retrying once…`;
      }
      break;
    case "delta":
      el("stream").textContent += msg.delta;
      break;
    case "done": {
      const r = msg.result;
      el("status").textContent = r.ok ? "Valid JSON matching the schema." : "Failed validation after retry.";
      el("result").textContent = r.ok
        ? JSON.stringify(r.value, null, 2)
        : r.attempts.at(-1).errors.join("\n");
      el("metrics").textContent =
        `attempts ${r.attempts.length} · latency ${Math.round(r.latencyMs)} ms · ` +
        `tokens in ${r.usage.inputTokens} / out ${r.usage.outputTokens}`;
      break;
    }
    case "error":
      el("status").textContent = `Error: ${msg.error}`;
      break;
  }
});

loadSettings();
