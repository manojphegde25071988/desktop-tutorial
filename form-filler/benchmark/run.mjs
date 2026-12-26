import { readFile, writeFile } from 'node:fs/promises';
import { matchFields, MODEL, PRICE } from '../haiku.js';

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) throw new Error('Set ANTHROPIC_API_KEY first.');
const tasks = JSON.parse(await readFile(new URL('./tasks.json', import.meta.url)));
const pairs = (list) => list.map(String).sort().join(';');
let success = 0, valid = 0, latency = 0, cost = 0;

for (const task of tasks) {
  let result;
  try {
    result = await matchFields({ apiKey, fields: task.fields, answers: task.answers });
    const got = pairs(result.matches.map((m) => [m.field, m.answer]));
    const ok = got === pairs(task.expected);
    success += ok;
    console.log(`${task.id}: ${ok ? 'pass' : `FAIL (got ${got})`}`);
  } catch (error) {
    if (!error.usage) throw error; // network or API problem: don't report it as a model failure
    result = error;
    console.log(`${task.id}: FAIL (${error.message})`);
  }
  valid += result.firstJsonValid;
  latency += result.latencyMs;
  cost += (result.usage.input * PRICE.input + result.usage.output * PRICE.output) / 1e6;
}

const n = tasks.length;
const table = `# Field-matching benchmark

Run ${new Date().toISOString().slice(0, 10)}. Success means exactly the expected pairs. Latency includes any retry. Cost is estimated from reported token usage.

| Model | Tasks | Success | First-reply valid JSON | Mean latency | Total cost |
| --- | ---: | ---: | ---: | ---: | ---: |
| ${MODEL} | ${n} | ${success}/${n} | ${valid}/${n} | ${Math.round(latency / n)} ms | $${cost.toFixed(6)} |
`;
console.log(table);
await writeFile(new URL('./results.md', import.meta.url), table);
