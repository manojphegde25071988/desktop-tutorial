# Session 1 Structured AI

A Manifest V3 Chrome extension that streams responses from Gemini Flash or Claude Haiku, requests JSON, validates every completed response against a JSON Schema, and retries once with the validation error included in the corrective prompt.

## Load the extension

1. Open `chrome://extensions/`.
2. Turn on Developer mode and choose **Load unpacked**.
3. Select this repository directory.
4. Open the extension's **Settings** and enter an API key for the provider you want to use.

The key is stored in this Chrome profile's `chrome.storage.local`; it is not encrypted by the extension. Do not use a shared browser profile or commit a key. Model IDs are editable in Settings.

The enforced response schema is:

```json
{
  "type": "object",
  "properties": {
    "answer": { "type": "string", "minLength": 1 },
    "confidence": { "type": "number", "minimum": 0, "maximum": 1 },
    "caveats": { "type": "array", "items": { "type": "string" } }
  },
  "required": ["answer", "confidence", "caveats"],
  "additionalProperties": false
}
```

Gemini receives its native JSON response schema. Claude receives the schema in its system instruction. Both responses are streamed into the popup and independently validated in the extension before being shown as a validated result. A failed parse or schema check triggers exactly one retry with the validation error and prior reply included.

## Baseline benchmark

The reproducible five-prompt set, expected-answer checks, metric definitions, and runner are under [`benchmark/`](benchmark/). The results table is [`benchmark/results.md`](benchmark/results.md). It is marked not run because no model API keys were available; the runner uses provider token usage and requires explicit per-million token rates to report cost rather than guessing. Valid-JSON rate means syntactically parseable first replies; schema compliance is independently enforced and reflected in task success.

Run tests with `npm test`. Run the benchmark with `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, and the four rate variables set:

```sh
GEMINI_INPUT_USD_PER_MILLION=... \
GEMINI_OUTPUT_USD_PER_MILLION=... \
ANTHROPIC_INPUT_USD_PER_MILLION=... \
ANTHROPIC_OUTPUT_USD_PER_MILLION=... \
node benchmark/run.mjs --write-results
```

Optional `GEMINI_MODEL` and `ANTHROPIC_MODEL` variables override the default model IDs. The runner reports task success, first-reply valid-JSON rate, mean end-to-end latency (including retry), and estimated cost.
