// Injected into the current page. Reads and fills form fields; never submits.
(() => {
  const SENSITIVE = /password|passcode|\bcvv\b|\bcvc\b|card ?(number|no)\b|expiry|\botp\b|one.time|\bpin\b(?! ?code)|\bssn\b|social security|aadh?aar|\bpan\b|passport|account ?(number|no)\b/;
  const SKIP_TYPES = ['password', 'hidden', 'file', 'submit', 'button', 'reset', 'image', 'checkbox'];

  // "firstName", "first_name*" and "First Name:" all become "first name".
  const clean = (text) => (text || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

  function labelOf(el) {
    // A radio button's own label is the option ("Male"); the question is the legend.
    if (el.type === 'radio') return el.closest('fieldset')?.querySelector('legend')?.textContent;
    const label = el.labels?.[0];
    if (label) {
      const copy = label.cloneNode(true);
      copy.querySelectorAll('input, select, textarea').forEach((n) => n.remove());
      return copy.textContent;
    }
    const ids = el.getAttribute('aria-labelledby');
    if (ids) return ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ');
    return el.getAttribute('aria-label') || el.placeholder;
  }

  // The names a field goes by, most reliable first.
  function aliases(el) {
    const auto = clean(el.getAttribute('autocomplete'));
    return [
      auto && !['on', 'off'].includes(auto) ? 'auto:' + auto : '',
      clean(labelOf(el)) && 'label:' + clean(labelOf(el)),
      clean(el.name) && 'name:' + clean(el.name),
    ].filter(Boolean);
  }

  function fields() {
    return [...document.querySelectorAll('input, select, textarea')].filter((el) => {
      if (SKIP_TYPES.includes(el.type) || el.disabled || el.readOnly) return false;
      if (!el.getClientRects().length) return false; // invisible, including honeypots
      const about = [el.getAttribute('autocomplete'), el.name, el.id, labelOf(el)].map(clean).join(' | ');
      const checked = /pin ?code/.test(about) ? about.replace(/\bpin\b/g, '') : about; // postcode, not a secret
      return !/\bcc \w/.test(about) && !SENSITIVE.test(checked);
    });
  }

  function read() {
    const found = [];
    for (const el of fields()) {
      if (el.type === 'radio' && !el.checked) continue;
      const value = el.value.trim();
      const keys = aliases(el);
      if (!value || !keys.length) continue;
      const title = (labelOf(el) || el.name).replace(/[\s*:]+$/, '').trim();
      const text = el.tagName === 'SELECT' ? el.selectedOptions[0]?.text.trim() : undefined;
      found.push({ keys, title, value, text });
    }
    return found;
  }

  // Empty fields that no saved answer matches by name: the ones worth asking Claude about.
  function blanks(saved) {
    const found = new Map();
    for (const el of fields()) {
      const keys = aliases(el);
      const empty = el.tagName === 'SELECT' ? el.selectedIndex <= 0 : el.type === 'radio' ? !el.checked : !el.value;
      if (!empty || !keys.length || saved.some((s) => s.keys.some((k) => keys.includes(k)))) continue;
      found.set(keys[0], { key: keys[0], title: (labelOf(el) || el.name).replace(/\s+/g, ' ').replace(/[\s*:]+$/, '').trim() });
    }
    return [...found.values()];
  }

  // Set through the native setter so React and friends notice the change.
  function setValue(el, value) {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fill(saved) {
    let count = 0;
    const all = fields();
    for (const el of all) {
      // Never overwrite what is already there.
      if (el.type === 'radio') {
        if (all.some((o) => o.type === 'radio' && o.name === el.name && o.form === el.form && o.checked)) continue;
      } else if (el.tagName === 'SELECT') {
        if (el.selectedIndex > 0) continue;
      } else if (el.value) continue;

      let match;
      for (const key of aliases(el)) if ((match = saved.find((s) => s.keys.includes(key)))) break;
      if (!match) continue;

      if (el.type === 'radio') {
        if (el.value !== match.value) continue;
        el.click();
      } else if (el.tagName === 'SELECT') {
        const option = [...el.options].find((o) => o.value === match.value || o.text.trim() === match.text);
        if (!option) continue;
        setValue(el, option.value);
      } else {
        setValue(el, match.value);
        if (!el.value) continue; // the browser rejected it, e.g. text in a number box
      }
      el.style.outline = '2px solid #2e9e5b';
      count++;
    }
    return count;
  }

  globalThis.fillItIn = { read, blanks, fill };
})();
