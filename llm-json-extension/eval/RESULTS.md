# Results: Gemini Flash vs Claude Haiku

Baseline task set: `eval/tasks.json` (10 task-extraction inputs).
Schema: `shared/default-schema.js`. Retry policy: one retry with the validation error included.

Not yet run. Fill in from `eval/results/latest.md` after `npm run eval`.

| Model | Success | Valid JSON (after retry) | Valid on first try | Retried | Median latency (ms) | Avg tokens in/out | Cost per task |
|---|---|---|---|---|---|---|---|
| gemini-2.5-flash | _pending_ | _pending_ | _pending_ | _pending_ | _pending_ | _pending_ | _pending_ |
| claude-haiku-5-5 | _pending_ | _pending_ | _pending_ | _pending_ | _pending_ | _pending_ | _pending_ |

Definitions:
- **Success**: schema-valid and matches every expected field (priority, due date, title text, tags).
- **Valid JSON (after retry)**: final reply passes the schema check.
- **Valid on first try**: first reply passes, before any retry.
- **Cost per task**: average tokens × the rates in `eval/pricing.json`. Fill those in from the provider pricing pages first.

Notes: _add observations about failure modes here, e.g. which tasks failed and why._
