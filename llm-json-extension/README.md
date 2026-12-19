# LLM JSON Streamer

A Chrome extension that streams a reply from Gemini Flash or Claude Haiku, requires JSON that matches a schema, validates every reply, and retries once with the validation error if it fails. It also includes an eval harness that compares the two models.

## Files

- `manifest.json`, `popup.html`, `popup.js`, `background.js`: the extension (Manifest V3).
- `shared/`: schema checker, provider adapters with SSE streaming, prompts, and the validate-and-retry pipeline. Used by both the extension and the eval.
- `shared/default-schema.js`: the output schema. Edit this to change what gets extracted.
- `eval/tasks.json`: 10 baseline inputs with expected fields.
- `eval/run_eval.mjs`: runs both models and writes `eval/results/latest.md`.
- `eval/selftest.mjs`: offline test with a mocked `fetch`. Covers streaming, validation, and the retry path.
- `eval/RESULTS.md`: the results table to fill in.
- `DEMO_SCRIPT.md`: the outline for the video.

## Setup

1. Open `chrome://extensions`, turn on Developer mode, and click **Load unpacked**. Select this folder.
2. Click the extension icon. Choose a provider, confirm the model name, paste the API key, and click **Save settings**. Keys are stored in `chrome.storage.local`, in plain text, which is fine for a class project but not for production.
3. Paste a task sentence and click **Run**.

## Checks

```bash
npm test                      # offline: streaming, validation, retry (no API keys needed)
GEMINI_API_KEY=... ANTHROPIC_API_KEY=... npm run eval
```

Before running the eval, fill in the per-million-token prices in `eval/pricing.json` from each provider's pricing page. Until you do, the cost column shows "set pricing".

The model strings are defaults: `gemini-2.5-flash` and `claude-haiku-5-5`. Change them if your account uses different names.

## Notes

- Gemini is asked for JSON with `responseMimeType`. Claude is asked by prompt. Both replies go through the same schema check, so the comparison is fair.
- The popup's connection to the service worker closes if the popup is closed. The run keeps going in the background, but the output is lost.
- The retry sends the original request, the bad reply (truncated to 2000 characters), and the list of validation errors.
