const form = document.querySelector("#settings");
const status = document.querySelector("#status");
const fields = ["geminiModel", "geminiApiKey", "anthropicModel", "anthropicApiKey"];

const settings = await chrome.storage.local.get(fields);
for (const field of fields) {
  if (settings[field]) {
    form.elements[field].value = settings[field];
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(fields.map((field) => [
    field,
    form.elements[field].value.trim()
  ]));
  await chrome.storage.local.set(values);
  status.textContent = "Settings saved in this Chrome profile.";
});
