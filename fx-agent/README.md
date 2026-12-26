# Rate Watch Agent

A Chrome extension agent for currency questions. Claude Haiku decides which tool to call, the extension runs it, and the whole history goes back to the model until it has an answer. Every step is shown.

| Tool | What it does | Why a model alone cannot |
| --- | --- | --- |
| `get_exchange_rates` | Latest or daily historical rates from Frankfurter (ECB data) | It would guess or give stale rates |
| `calculate` | Exact arithmetic | Mental arithmetic can be wrong |
| `set_rate_alert` | Saves a target; the extension checks hourly and notifies | It cannot keep watching |

## Install
Open `chrome://extensions`, turn on **Developer mode**, **Load unpacked**, pick this folder. Paste your Claude API key in the popup.

## Logs
Run from this folder (Node 18 or newer). On Windows PowerShell set `$env:ANTHROPIC_API_KEY` first.

```sh
ANTHROPIC_API_KEY=... node run-examples.mjs
```

## Which tools the agent used

<!-- results -->
Not run yet: no logs exist until the command above is run with a real API key.
<!-- /results -->
