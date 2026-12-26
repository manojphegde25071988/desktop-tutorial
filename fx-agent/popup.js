import { runAgent, formatStep } from './agent.js';

const $ = (id) => document.getElementById(id);
const show = (text) => { $('log').textContent += text + '\n\n'; $('log').scrollTop = $('log').scrollHeight; };

const env = {
  async saveAlert(alert) {
    const { alerts = [] } = await chrome.storage.local.get('alerts');
    await chrome.storage.local.set({ alerts: [...alerts, alert] });
    chrome.runtime.sendMessage('check');
    return { saved: true, ...alert, note: 'Checked now and then hourly. ECB rates change once per working day.' };
  },
};

$('ask').onclick = async () => {
  const question = $('question').value.trim();
  const { apiKey } = await chrome.storage.local.get('apiKey');
  if (!question || !apiKey) return ($('log').textContent = apiKey ? 'Type a question first.' : 'Add your Claude API key below first.');
  $('ask').disabled = true;
  $('log').textContent = '';
  try {
    await runAgent({ apiKey, question, env, onStep: (step) => show(formatStep(step)) });
  } catch (error) {
    show('STOPPED: ' + error.message);
  } finally {
    $('ask').disabled = false;
  }
};
$('copy').onclick = () => navigator.clipboard.writeText($('log').textContent);
$('key').onchange = () => chrome.storage.local.set({ apiKey: $('key').value.trim() });
chrome.storage.local.get('apiKey').then(({ apiKey }) => ($('key').value = apiKey ?? ''));
