import { runWithValidation } from "./shared/pipeline.js";
import { TASK_SCHEMA } from "./shared/default-schema.js";

// The popup connects on the "llm" port and sends { type: "run", provider, model, input }.
// The API key is read here from storage, so it never travels through the popup.
chrome.runtime.onConnect.addListener((port) => {
  const send = (msg) => {
    try {
      port.postMessage(msg);
    } catch {
      // Popup was closed; keep the run going and drop the messages.
    }
  };

  port.onMessage.addListener(async (msg) => {
    if (msg.type !== "run") return;
    try {
      const { settings = {} } = await chrome.storage.local.get("settings");
      const apiKey = settings.keys?.[msg.provider];
      if (!apiKey) {
        send({ type: "error", error: `No API key saved for ${msg.provider}` });
        return;
      }

      const result = await runWithValidation({
        provider: msg.provider,
        model: msg.model,
        apiKey,
        input: msg.input,
        schema: TASK_SCHEMA,
        maxRetries: 1,
        onAttempt: (n) => send({ type: "attempt", n }),
        onDelta: (delta) => send({ type: "delta", delta }),
      });
      send({ type: "done", result });
    } catch (e) {
      send({ type: "error", error: e.message ?? String(e) });
    }
  });
});
