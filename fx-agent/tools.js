// The three tools. Errors say what was wrong and what to do, so the model can correct itself.
const API = 'https://api.frankfurter.dev/v1';

export const TOOLS = [
  {
    name: 'get_exchange_rates',
    description: 'Real exchange rates (European Central Bank, one per working day). Gives the latest rate, or every daily rate between start_date and end_date.',
    input_schema: {
      type: 'object',
      properties: {
        base: { type: 'string', description: '3-letter currency to convert from, e.g. USD' },
        quote: { type: 'string', description: '3-letter currency to convert to, e.g. INR' },
        start_date: { type: 'string', description: 'Optional, YYYY-MM-DD' },
        end_date: { type: 'string', description: 'Optional, YYYY-MM-DD. Needs start_date.' },
      },
      required: ['base', 'quote'],
    },
  },
  {
    name: 'calculate',
    description: 'Exact arithmetic. Use it for every calculation. Supports numbers, + - * / ^, parentheses and exp(x).',
    input_schema: {
      type: 'object',
      properties: { expression: { type: 'string', description: 'e.g. (2500*88.2)-(2500*86.9) or exp(1)+exp(2)' } },
      required: ['expression'],
    },
  },
  {
    name: 'set_rate_alert',
    description: 'Watch a currency pair and notify the user once the rate goes above or below a target. Checked hourly.',
    input_schema: {
      type: 'object',
      properties: {
        base: { type: 'string' },
        quote: { type: 'string' },
        direction: { type: 'string', enum: ['above', 'below'] },
        target: { type: 'number', description: 'Rate that triggers the notification' },
      },
      required: ['base', 'quote', 'direction', 'target'],
    },
  },
];

function code(value, name) {
  const text = String(value ?? '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(text)) throw new Error(`${name} must be a 3-letter currency code such as USD or INR, got "${value}".`);
  return text;
}

async function getRates({ base, quote, start_date, end_date }) {
  base = code(base, 'base');
  quote = code(quote, 'quote');
  if (base === quote) throw new Error('base and quote must be different currencies.');
  for (const date of [start_date, end_date]) {
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Dates must be YYYY-MM-DD, got "${date}".`);
  }
  if (end_date && !start_date) throw new Error('end_date needs a start_date.');
  const path = start_date ? `${start_date}..${end_date ?? ''}` : 'latest';
  const response = await fetch(`${API}/${path}?base=${base}&symbols=${quote}`);
  if (!response.ok) throw new Error(`Rate service returned ${response.status}. Check that ${base} and ${quote} are supported and the dates are not in the future.`);
  const data = await response.json();
  if (!start_date) return { base, quote, date: data.date, rate: data.rates[quote] };
  const rates = Object.fromEntries(Object.entries(data.rates).map(([date, r]) => [date, r[quote]]));
  return { base, quote, rates };
}

// A small parser, because Chrome extensions are not allowed to use eval().
export function calculate({ expression }) {
  const tokens = String(expression ?? '').match(/\d+(\.\d+)?|exp|\S/g) ?? [];
  let at = 0;
  const bad = () => new Error(`Cannot calculate "${expression}". Use only numbers, + - * / ^, parentheses and exp(x), without commas or currency signs.`);
  const take = (t) => tokens[at] === t && ++at;
  const sum = () => {
    let v = product();
    for (;;) {
      if (take('+')) v += product();
      else if (take('-')) v -= product();
      else return v;
    }
  };
  const product = () => {
    let v = unary();
    for (;;) {
      if (take('*')) v *= unary();
      else if (take('/')) v /= unary();
      else return v;
    }
  };
  const unary = () => (take('-') ? -unary() : power());
  const power = () => {
    const v = atom();
    return take('^') ? v ** unary() : v;
  };
  const group = () => {
    if (!take('(')) throw bad();
    const v = sum();
    if (!take(')')) throw bad();
    return v;
  };
  const atom = () => {
    if (take('exp')) return Math.exp(group());
    if (tokens[at] === '(') return group();
    if (!/^\d/.test(tokens[at] ?? '')) throw bad();
    return Number(tokens[at++]);
  };
  const result = sum();
  if (at !== tokens.length) throw bad();
  if (!Number.isFinite(result)) throw new Error('The result is not a finite number. Check for division by zero.');
  return { expression, result };
}

async function setAlert({ base, quote, direction, target }, env) {
  base = code(base, 'base');
  quote = code(quote, 'quote');
  if (!['above', 'below'].includes(direction)) throw new Error('direction must be "above" or "below".');
  if (!(typeof target === 'number' && target > 0)) throw new Error('target must be a positive number.');
  const { rate } = await getRates({ base, quote }); // also proves the pair exists
  return env.saveAlert({ base, quote, direction, target, rateWhenSet: rate });
}

export async function runTool(name, input, env) {
  if (name === 'get_exchange_rates') return getRates(input);
  if (name === 'calculate') return calculate(input);
  if (name === 'set_rate_alert') return setAlert(input, env);
  throw new Error(`Unknown tool "${name}". Available: ${TOOLS.map((t) => t.name).join(', ')}.`);
}
