// Checks saved alerts every hour, even when the popup is closed.
import { runTool } from './tools.js';

async function check() {
  const { alerts = [] } = await chrome.storage.local.get('alerts');
  const remaining = [];
  for (const alert of alerts) {
    try {
      const { rate, date } = await runTool('get_exchange_rates', alert);
      const hit = alert.direction === 'above' ? rate > alert.target : rate < alert.target;
      if (!hit) { remaining.push(alert); continue; }
      await chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon.png',
        title: `${alert.base}/${alert.quote} is ${alert.direction} ${alert.target}`,
        message: `The rate was ${rate} on ${date}.`,
      });
    } catch (error) {
      console.error(error);
      remaining.push(alert); // try again next hour
    }
  }
  await chrome.storage.local.set({ alerts: remaining });
}

chrome.alarms.onAlarm.addListener(check);
chrome.alarms.create('check-rates', { periodInMinutes: 60 });
chrome.runtime.onMessage.addListener((message) => { if (message === 'check') check(); });
