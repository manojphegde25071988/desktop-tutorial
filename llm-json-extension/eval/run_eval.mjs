// Runs the baseline task set against each model and writes a results table.
//
// Usage:
//   GEMINI_API_KEY=... ANTHROPIC_API_KEY=... npm run eval
//   MODELS="gemini:gemini-2.5-flash,anthropic:claude-haiku-5-5" npm run eval
//
// Cost needs the per-million-token prices in eval/pricing.json. Fill them in
// from each provider's pricing page; until then cost shows "set pricing".

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { runWithValidation } from "../shared/pipeline.js";
import { TASK_SCHEMA } from "../shared/default-schema.js";

const tasks = JSON.parse(await readFile(new URL("tasks.json", import.meta.url), "utf8"));
const pricing = JSON.parse(await readFile(new URL("pricing.json", import.meta.url), "utf8"));

const models = (process.env.MODELS ?? "gemini:gemini-2.5-flash,anthropic:claude-haiku-5-5")
  .split(",")
  .map((s) => {
    const i = s.indexOf(":");
    return { provider: s.slice(0, i), model: s.slice(i + 1) };
  });

const keys = { gemini: process.env.GEMINI_API_KEY, anthropic: process.env.ANTHROPIC_API_KEY };
const summaries = [];
const details = {};

for (const { provider, model } of models) {
  const apiKey = keys[provider];
  if (!apiKey) {
    const name = provider === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY";
    throw new Error(`Set ${name} before running ${model}`);
  }

  const rows = [];
  for (const task of tasks) {
    try {
      const r = await runWithValidation({
        provider, model, apiKey, input: task.input, schema: TASK_SCHEMA, maxRetries: 1,
      });
      const score = scoreTask(r.ok ? r.value : undefined, task.expected);
      rows.push({
        id: task.id,
        schemaValid: r.ok,
        firstTryValid: r.attempts[0].errors.length === 0,
        retried: r.attempts.length > 1,
        success: score.success,
        reasons: score.reasons,
        latencyMs: Math.round(r.latencyMs),
        inputTokens: r.usage.inputTokens,
        outputTokens: r.usage.outputTokens,
        finalReply: r.attempts.at(-1).text,
      });
    } catch (e) {
      rows.push({
        id: task.id, schemaValid: false, firstTryValid: false, retried: false, success: false,
        reasons: [`request failed: ${e.message}`], latencyMs: 0, inputTokens: 0, outputTokens: 0, finalReply: "",
      });
    }
    console.log(`${model} ${task.id} done`);
  }

  details[model] = rows;
  summaries.push(summarize(provider, model, rows, pricing[model]));
}

const table = toMarkdown(summaries);
console.log("\n" + table);

await mkdir(new URL("results/", import.meta.url), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
await writeFile(new URL(`results/run-${stamp}.json`, import.meta.url), JSON.stringify({ summaries, details }, null, 2));
await writeFile(new URL("results/latest.md", import.meta.url), table + "\n");
console.log(`\nWrote eval/results/run-${stamp}.json and eval/results/latest.md`);

// ---- helpers ----

function scoreTask(value, expected) {
  if (value === undefined) return { success: false, reasons: ["schema validation failed"] };
  const reasons = [];
  if (value.priority !== expected.priority) reasons.push(`priority ${value.priority} != ${expected.priority}`);
  if ((value.due_date ?? null) !== (expected.due_date ?? null)) {
    reasons.push(`due_date ${value.due_date} != ${expected.due_date}`);
  }
  if (expected.title_contains && !value.title.toLowerCase().includes(expected.title_contains.toLowerCase())) {
    reasons.push(`title missing "${expected.title_contains}"`);
  }
  const tags = value.tags.map((t) => t.toLowerCase());
  for (const t of expected.tags_include ?? []) {
    if (!tags.includes(t.toLowerCase())) reasons.push(`missing tag "${t}"`);
  }
  return { success: reasons.length === 0, reasons };
}

function summarize(provider, model, rows, price) {
  const n = rows.length;
  const pct = (key) => `${Math.round((100 * rows.filter((r) => r[key]).length) / n)}%`;
  const latencies = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  const avg = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) / n);
  const avgIn = avg(rows.map((r) => r.inputTokens));
  const avgOut = avg(rows.map((r) => r.outputTokens));
  const hasPrice = price?.inputPerMTok != null && price?.outputPerMTok != null;
  const costPerTask = hasPrice ? (avgIn * price.inputPerMTok + avgOut * price.outputPerMTok) / 1e6 : null;
  return {
    provider,
    model,
    tasks: n,
    success: pct("success"),
    validJson: pct("schemaValid"),
    firstTryValid: pct("firstTryValid"),
    retried: rows.filter((r) => r.retried).length,
    medianLatencyMs: latencies[Math.floor(n / 2)],
    avgInputTokens: avgIn,
    avgOutputTokens: avgOut,
    costPerTaskUsd: costPerTask,
  };
}

function toMarkdown(summaries) {
  const header =
    "| Model | Success | Valid JSON (after retry) | Valid on first try | Retried | Median latency (ms) | Avg tokens in/out | Cost per task |\n" +
    "|---|---|---|---|---|---|---|---|";
  const lines = summaries.map((s) =>
    `| ${s.model} | ${s.success} | ${s.validJson} | ${s.firstTryValid} | ${s.retried} | ${s.medianLatencyMs} | ` +
    `${s.avgInputTokens}/${s.avgOutputTokens} | ${s.costPerTaskUsd == null ? "set pricing" : "$" + s.costPerTaskUsd.toFixed(6)} |`
  );
  return [header, ...lines].join("\n");
}
