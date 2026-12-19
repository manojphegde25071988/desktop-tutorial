import { readFile, writeFile } from "node:fs/promises";
import { generateValidated } from "../src/assistant.js";

const tasks = JSON.parse(await readFile(new URL("./tasks.json", import.meta.url), "utf8"));
const models = [
  {
    provider: "gemini",
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    apiKey: process.env.GEMINI_API_KEY,
    inputRate: process.env.GEMINI_INPUT_USD_PER_MILLION,
    outputRate: process.env.GEMINI_OUTPUT_USD_PER_MILLION
  },
  {
    provider: "anthropic",
    model: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-20241022",
    apiKey: process.env.ANTHROPIC_API_KEY,
    inputRate: process.env.ANTHROPIC_INPUT_USD_PER_MILLION,
    outputRate: process.env.ANTHROPIC_OUTPUT_USD_PER_MILLION
  }
];

for (const model of models) {
  if (!model.apiKey) throw new Error(`Set ${model.provider === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY"} to run the benchmark.`);
}

const results = [];
for (const model of models) {
  let successes = 0;
  let initiallyValid = 0;
  let totalLatencyMs = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  for (const task of tasks) {
    const startedAt = Date.now();
    try {
      const reply = await generateValidated({ ...model, prompt: task.prompt });
      totalLatencyMs += reply.latencyMs;
      inputTokens += reply.usage.inputTokens;
      outputTokens += reply.usage.outputTokens;
      if (reply.initialJsonValid) initiallyValid += 1;
      const answer = reply.value.answer.toLowerCase();
      if (task.expectedTerms.every((term) => answer.includes(term.toLowerCase()))) successes += 1;
    } catch (error) {
      totalLatencyMs += error.latencyMs ?? Date.now() - startedAt;
      inputTokens += error.usage?.inputTokens ?? 0;
      outputTokens += error.usage?.outputTokens ?? 0;
      if (error.initialJsonValid) initiallyValid += 1;
      console.error(`${model.provider}/${task.id}: ${error.message}`);
    }
  }

  const ratesConfigured = model.inputRate !== undefined && model.outputRate !== undefined;
  const cost = ratesConfigured
    ? (inputTokens * Number(model.inputRate) + outputTokens * Number(model.outputRate)) / 1_000_000
    : null;
  results.push({
    provider: model.provider,
    model: model.model,
    successRate: successes / tasks.length,
    firstReplyValidJsonRate: initiallyValid / tasks.length,
    averageLatencyMs: Math.round(totalLatencyMs / tasks.length),
    costUsd: cost,
    tasks: tasks.length
  });
}

const report = [
  "# Baseline benchmark results",
  "",
  `Run date: ${new Date().toISOString().slice(0, 10)} · ${tasks.length} prompts per model`,
  "",
  "Success means the validated `answer` contains every task's listed expected term (case-insensitive). Valid-JSON rate measures whether the first response parses as JSON, before schema validation or retry. Latency is end-to-end per task, including a validation retry. Cost uses provider-reported token usage and the per-million rates supplied in environment variables; leave rates unset rather than guessing.",
  "",
  "| Model | Task success | First-reply valid JSON | Mean latency | Cost |",
  "| --- | ---: | ---: | ---: | ---: |",
  ...results.map((item) => `| ${item.model} | ${(item.successRate * 100).toFixed(0)}% | ${(item.firstReplyValidJsonRate * 100).toFixed(0)}% | ${item.averageLatencyMs} ms | ${item.costUsd === null ? "rates not configured" : `$${item.costUsd.toFixed(6)}`} |`),
  ""
].join("\n");

console.log(report);
if (process.argv.includes("--write-results")) {
  await writeFile(new URL("./results.md", import.meta.url), report);
  console.log("Wrote benchmark/results.md");
}
