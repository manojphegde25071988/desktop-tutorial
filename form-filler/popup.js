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
  $(id).onclick = () => action().catch(() => say("Chrome doesn't allow extensions on this page."));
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

load().then(render);
