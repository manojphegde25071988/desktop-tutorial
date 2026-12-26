import { matchFields } from './haiku.js';

const $ = (id) => document.getElementById(id);
const load = async () => (await chrome.storage.local.get({ answers: [] })).answers;
const say = (message) => ($('status').textContent = message);

async function onPage(method, arg = null) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const target = { tabId: tab.id };
  await chrome.scripting.executeScript({ target, files: ['fields.js'] });
  const [{ result }] = await chrome.scripting.executeScript({
    target,
    func: (m, a) => globalThis.fillItIn[m](a),
    args: [method, arg],
  });
  return result;
}

async function save(answers) {
  await chrome.storage.local.set({ answers });
  render(answers);
}

function render(answers) {
  $('list').replaceChildren(...answers.map((answer, i) => {
    const item = document.createElement('li');
    const text = document.createElement('span');
    const title = document.createElement('small');
    title.textContent = answer.title;
    text.append(title, answer.text ?? answer.value);
    const remove = document.createElement('button');
    remove.textContent = '✕';
    remove.title = 'Forget ' + answer.title;
    remove.onclick = () => save(answers.filter((_, j) => j !== i));
    item.append(text, remove);
    return item;
  }));
}

function run(id, action) {
  $(id).onclick = () => action().catch((e) => say(/Claude|Reply/.test(e.message) ? e.message
    : /Cannot access|cannot be scripted/.test(e.message) ? "Chrome doesn't allow extensions on this page."
    : 'Something went wrong: ' + e.message));
}

run('remember', async () => {
  const found = await onPage('read');
  if (!found.length) return say('Nothing to remember. Type into the form first.');
  const old = (await load()).filter((o) => !found.some((f) => f.keys.some((k) => o.keys.includes(k))));
  await save([...found, ...old]);
  say(`Remembered ${found.length} field(s).`);
});

run('fill', async () => {
  const count = await onPage('fill', await load());
  say(count ? `Filled ${count} field(s). Check them before you submit.` : 'No empty fields matched.');
});

run('smart', async () => {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  if (!apiKey) return say('Add your Claude API key below first.');
  const saved = await load();
  if (!saved.length) return say('Remember a form first.');
  const blanks = await onPage('blanks', saved);
  let matches = [];
  $('stream').textContent = '';
  if (blanks.length) {
    $('smart').disabled = true;
    say('Asking Claude Haiku…');
    try {
      ({ matches } = await matchFields({
        apiKey,
        fields: blanks.map((b) => b.title),
        answers: saved.map((a) => a.title),
        onText: (text) => ($('stream').textContent += text),
        onRetry: () => { $('stream').textContent = ''; say('Reply failed validation. Retrying…'); },
      }));
    } finally {
      $('smart').disabled = false;
    }
  }
  // Teach this one fill the new field names. Not saved, so a wrong guess doesn't stick.
  const extra = saved.map((a, i) => ({
    ...a,
    keys: [...a.keys, ...matches.filter((m) => m.answer === i).map((m) => blanks[m.field].key)],
  }));
  const count = await onPage('fill', extra);
  say(count ? `Filled ${count} field(s). Check them before you submit.` : 'No empty fields matched.');
});

$('key').onchange = () => chrome.storage.local.set({ apiKey: $('key').value.trim() });
chrome.storage.local.get('apiKey').then(({ apiKey }) => ($('key').value = apiKey ?? ''));
load().then(render);
