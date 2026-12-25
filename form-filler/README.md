# Fill It In

A Chrome extension that remembers what you type into a form and fills similar forms later. Remember and Fill need no account or API key. The optional Smart fill uses your Claude API key.

## Install
1. Open `chrome://extensions/`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this `form-filler` folder.

## Use
1. Fill in any form by hand, click the extension icon, then **Remember this page**.
2. On the next form, click **Fill this page**.

## Smart fill
Open **Claude API key** in the popup and paste your key. **Smart fill** then asks Claude Haiku to match differently worded fields ("Given name" to "First name"). The question labels are sent to Anthropic; your answers are not. The reply streams into the popup, is checked against a JSON schema, and is retried once with the error if it fails.

## Test and benchmark
```sh
node --test
ANTHROPIC_API_KEY=... node benchmark/run.mjs
```
The benchmark writes [`benchmark/results.md`](benchmark/results.md).

## Good to know
- Answers stay in this Chrome profile, unencrypted. Delete any with ✕.
- It skips passwords, card details, OTPs and ID numbers that it can recognise by name. Check the list after remembering.
- It never overwrites a filled field and never submits.
- Checkboxes and forms inside embedded frames are not handled. Fields match by their label or internal name, so differently worded forms may be missed.

## How it works
- `manifest.json` tells Chrome what the extension is. `activeTab` means it can see a page only after you click its icon.
- `popup.html` and `popup.js` are the little window with the two buttons.
- `fields.js` runs inside the web page to read and fill the fields.
