import { generateValidated } from "./src/assistant.js";

const providerSelect = document.querySelector("#provider");
const promptInput = document.querySelector("#prompt");
const submitButton = document.querySelector("#submit");
const status = document.querySelector("#status");
const stream = document.querySelector("#stream");
const result = document.querySelector("#result");

submitButton.addEventListener("click", async () => {
  const prompt = promptInput.value.trim();
  if (!prompt) {
    status.textContent = "Enter a prompt first.";
    return;
  }

  const provider = providerSelect.value;
  const settings = await chrome.storage.local.get([
    "geminiApiKey",
    "anthropicApiKey",
    "geminiModel",
    "anthropicModel"
  ]);
  const apiKey = provider === "gemini" ? settings.geminiApiKey : settings.anthropicApiKey;
  const model = provider === "gemini"
    ? settings.geminiModel || "gemini-2.5-flash"
    : settings.anthropicModel || "claude-3-5-haiku-20241022";

  if (!apiKey) {
    status.textContent = "Add this provider's API key in Settings.";
    return;
  }

  submitButton.disabled = true;
  result.textContent = "";
  stream.textContent = "";
  status.textContent = "Connecting…";
  try {
    const reply = await generateValidated({
      provider,
      apiKey,
      model,
      prompt,
      onAttemptStart(attempt) {
        stream.textContent = "";
        status.textContent = attempt === 1
          ? "Streaming response…"
          : "Validation failed; retrying with the error included…";
      },
      onChunk(chunk) {
        stream.textContent += chunk;
      }
    });
    result.textContent = JSON.stringify(reply.value, null, 2);
    status.textContent = reply.initialJsonValid
      ? `Valid JSON on first reply · ${reply.latencyMs} ms`
      : `Validated after one retry · ${reply.latencyMs} ms`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});
