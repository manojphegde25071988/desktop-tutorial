// The agent loop: ask the model, run the tools it asks for, send everything back, repeat.
import { TOOLS, runTool } from './tools.js';

export const MODEL = 'claude-haiku-5-5';
const MAX_TURNS = 8;

async function askModel(apiKey, messages) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8000,
      system: `You are a currency assistant. Today is ${new Date().toISOString().slice(0, 10)}. Never guess a rate or do arithmetic yourself: use the tools. Before each tool call, say in one short sentence why you are making it.`,
      tools: TOOLS,
      messages, // the whole history, every time
    }),
  });
  if (!response.ok) throw new Error(`Claude request failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

export async function runAgent({ apiKey, question, env, onStep = () => {} }) {
  const messages = [{ role: 'user', content: question }];
  onStep({ type: 'question', text: question });

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const reply = await askModel(apiKey, messages);
    messages.push({ role: 'assistant', content: reply.content });
    for (const block of reply.content) {
      if (block.type === 'text') onStep({ type: 'model', turn, text: block.text });
    }
    if (reply.stop_reason === 'end_turn') return messages;
    if (reply.stop_reason !== 'tool_use') throw new Error(`Claude stopped early (${reply.stop_reason}).`);

    const results = [];
    for (const call of reply.content.filter((b) => b.type === 'tool_use')) {
      onStep({ type: 'call', turn, name: call.name, input: call.input });
      let output, failed = false;
      try {
        output = await runTool(call.name, call.input, env);
      } catch (error) {
        output = { error: error.message };
        failed = true;
      }
      onStep({ type: 'result', turn, name: call.name, output, failed });
      results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(output), is_error: failed });
    }
    messages.push({ role: 'user', content: results });
  }
  throw new Error(`No final answer after ${MAX_TURNS} turns.`);
}

export function formatStep(s) {
  if (s.type === 'question') return `QUESTION: ${s.text}`;
  if (s.type === 'model') return `LLM (turn ${s.turn}): ${s.text}`;
  if (s.type === 'call') return `TOOL CALL: ${s.name}(${JSON.stringify(s.input)})`;
  return `TOOL ${s.failed ? 'ERROR' : 'RESULT'}: ${JSON.stringify(s.output)}`;
}
