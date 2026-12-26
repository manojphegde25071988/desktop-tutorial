// Runs the example questions, saves each full conversation to logs/, and lists the tools used in the README.
import { readFile, writeFile } from 'node:fs/promises';
import { runAgent, formatStep, MODEL } from './agent.js';

const EXAMPLES = [
  'How has USD to INR moved over the last 30 days, and what is the difference on $2,500 between the best and worst day?',
  'Calculate the sum of the exponential values of the first 6 Fibonacci numbers (1, 1, 2, 3, 5, 8).',
  'Tell me when 1 euro goes 1% above its current rate in rupees.',
];
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) throw new Error('Set ANTHROPIC_API_KEY first.');
const env = { saveAlert: (alert) => ({ saved: false, ...alert, note: 'Command-line test run: no notification is scheduled. The Chrome extension saves and checks alerts.' }) };

const rows = [];
for (const [i, question] of EXAMPLES.entries()) {
  const lines = [], used = [];
  let outcome = 'finished';
  try {
    await runAgent({ apiKey, question, env, onStep: (s) => {
      if (s.type === 'call') used.push(s.name);
      lines.push(formatStep(s));
      console.log(formatStep(s), '\n');
    } });
  } catch (error) {
    outcome = 'failed';
    lines.push('STOPPED: ' + error.message);
    console.log(lines.at(-1));
  }
  const file = `logs/example-${i + 1}.md`;
  await writeFile(new URL(file, import.meta.url), `# Example ${i + 1}\n\nModel: ${MODEL}. Run: ${new Date().toISOString()}.\n\n\`\`\`text\n${lines.join('\n\n')}\n\`\`\`\n`);
  rows.push(`| [${i + 1}](${file}) | ${question} | ${used.join(' → ') || 'none'} | ${outcome} |`);
}

const readme = new URL('./README.md', import.meta.url);
const table = `<!-- results -->\n| Example | Question | Tools used, in order | Outcome |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n<!-- /results -->`;
await writeFile(readme, (await readFile(readme, 'utf8')).replace(/<!-- results -->[\s\S]*<!-- \/results -->/, () => table));
