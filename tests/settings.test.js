'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  STORAGE_KEY,
  MAX_INSTRUCTIONS_LENGTH,
  DEFAULT_SETTINGS,
  clampCreativity,
  getCreativityLabel,
  formatCreativityValue,
  formatGreeting,
  formatCharacterCount,
  sanitizeSettings,
  validateSettings,
  settingsEqual,
  loadSettings,
  saveSettings,
  resetStorageToDefaults,
  initApp,
} = require('../script.js');

function createMemoryStorage(initialEntries = {}) {
  const map = new Map(Object.entries(initialEntries));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

class MockClassList {
  constructor() {
    this._set = new Set();
  }
  add(...names) {
    names.forEach((n) => this._set.add(n));
  }
  remove(...names) {
    names.forEach((n) => this._set.delete(n));
  }
  toggle(name, force) {
    if (force === undefined) {
      if (this._set.has(name)) {
        this._set.delete(name);
        return false;
      }
      this._set.add(name);
      return true;
    }
    if (force) {
      this._set.add(name);
    } else {
      this._set.delete(name);
    }
    return Boolean(force);
  }
  contains(name) {
    return this._set.has(name);
  }
}

class MockElement {
  constructor(id, tagName = 'DIV', type = '') {
    this.id = id;
    this.tagName = tagName.toUpperCase();
    this.type = type;
    this.value = '';
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.open = false;
    this.attributes = new Map();
    this.classList = new MockClassList();
    this.listeners = new Map();
    this.focused = false;
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type).push(fn);
  }
  dispatchEvent(event) {
    const evt = {
      target: this,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...event,
    };
    const handlers = this.listeners.get(evt.type) || [];
    for (const handler of handlers) {
      handler(evt);
    }
    return evt;
  }
  focus() {
    this.focused = true;
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
  }
}

function createMockDocument({ supportDialog = true } = {}) {
  const root = new MockElement('html', 'HTML');
  root.setAttribute('data-theme', 'light');

  const radios = {
    replyLength: [
      Object.assign(new MockElement('reply-length-short', 'INPUT', 'radio'), { value: 'short', name: 'replyLength' }),
      Object.assign(new MockElement('reply-length-medium', 'INPUT', 'radio'), { value: 'medium', name: 'replyLength', checked: true }),
      Object.assign(new MockElement('reply-length-long', 'INPUT', 'radio'), { value: 'long', name: 'replyLength' }),
    ],
    theme: [
      Object.assign(new MockElement('theme-light', 'INPUT', 'radio'), { value: 'light', name: 'theme', checked: true }),
      Object.assign(new MockElement('theme-dark', 'INPUT', 'radio'), { value: 'dark', name: 'theme' }),
    ],
  };

  function setRadioChecked(group, value) {
    for (const radio of radios[group]) {
      radio.checked = radio.value === value;
    }
  }

  const form = new MockElement('settings-form', 'FORM');
  form.querySelector = (selector) => {
    const checkedMatch = selector.match(/^input\[name="([^"]+)"\]:checked$/);
    if (checkedMatch) {
      return (radios[checkedMatch[1]] || []).find((r) => r.checked) || null;
    }
    const valueMatch = selector.match(/^input\[name="([^"]+)"\]\[value="([^"]+)"\]$/);
    if (valueMatch) {
      return (radios[valueMatch[1]] || []).find((r) => r.value === valueMatch[2]) || null;
    }
    return null;
  };

  const resetDialog = new MockElement('reset-dialog', 'DIALOG');
  if (!supportDialog) {
    resetDialog.showModal = undefined;
  }

  const byId = {
    'settings-form': form,
    'display-name': new MockElement('display-name', 'INPUT', 'text'),
    'display-name-error': new MockElement('display-name-error', 'P'),
    'greeting-preview': new MockElement('greeting-preview', 'P'),
    'ai-model': new MockElement('ai-model', 'SELECT'),
    'ai-model-description': new MockElement('ai-model-description', 'P'),
    creativity: new MockElement('creativity', 'INPUT', 'range'),
    'creativity-value': new MockElement('creativity-value', 'OUTPUT'),
    'reply-length-value': new MockElement('reply-length-value', 'OUTPUT'),
    'custom-instructions': new MockElement('custom-instructions', 'TEXTAREA'),
    'instructions-counter': new MockElement('instructions-counter', 'OUTPUT'),
    'instructions-error': new MockElement('instructions-error', 'P'),
    'save-btn': new MockElement('save-btn', 'BUTTON', 'submit'),
    'reset-btn': new MockElement('reset-btn', 'BUTTON', 'button'),
    'save-state-indicator': new MockElement('save-state-indicator', 'SPAN'),
    'status-message': new MockElement('status-message', 'P'),
    'recovery-notice': new MockElement('recovery-notice', 'DIV'),
    'reset-dialog': resetDialog,
    'cancel-reset-btn': new MockElement('cancel-reset-btn', 'BUTTON', 'button'),
    'confirm-reset-btn': new MockElement('confirm-reset-btn', 'BUTTON', 'button'),
  };

  byId['display-name-error'].hidden = true;
  byId['instructions-error'].hidden = true;
  byId['recovery-notice'].hidden = true;
  byId['save-btn'].disabled = true;

  const doc = {
    documentElement: root,
    getElementById(id) {
      return byId[id] || null;
    },
    elements: byId,
    radios,
    selectRadio(group, value) {
      setRadioChecked(group, value);
      form.dispatchEvent({ type: 'change', target: radios[group].find((r) => r.value === value) });
    },
  };

  return doc;
}

test('DEFAULT_SETTINGS defines Balanced model and valid defaults', () => {
  assert.equal(DEFAULT_SETTINGS.model, 'balanced');
  assert.equal(DEFAULT_SETTINGS.theme, 'light');
  assert.equal(DEFAULT_SETTINGS.replyLength, 'medium');
  assert.equal(DEFAULT_SETTINGS.creativity, 0.7);
  assert.equal(DEFAULT_SETTINGS.customInstructions, '');
  assert.equal(validateSettings(DEFAULT_SETTINGS).isValid, true);
});

test('formatGreeting trims whitespace and handles empty values', () => {
  assert.equal(formatGreeting('  Sam  '), 'Hello, Sam! How can I help you today?');
  assert.equal(formatGreeting(''), 'Hello! How can I help you today?');
  assert.equal(formatGreeting('   \t  '), 'Hello! How can I help you today?');
  assert.equal(formatGreeting(null), 'Hello! How can I help you today?');
});

test('creativity helpers clamp, round, and label values accurately', () => {
  assert.equal(clampCreativity(-0.5), 0);
  assert.equal(clampCreativity(1.4), 1);
  assert.equal(clampCreativity(0.30000000000000004), 0.3);
  assert.equal(getCreativityLabel(0.1), 'Focused');
  assert.equal(getCreativityLabel(0.4), 'Moderate');
  assert.equal(getCreativityLabel(0.7), 'Creative');
  assert.equal(getCreativityLabel(1.0), 'Expressive');
  assert.equal(formatCreativityValue(0), '0.0 \u2014 Focused');
  assert.equal(formatCreativityValue(0.8), '0.8 \u2014 Creative');
});

test('formatCharacterCount formats current and max lengths', () => {
  assert.equal(formatCharacterCount(''), `0 / ${MAX_INSTRUCTIONS_LENGTH} characters`);
  assert.equal(formatCharacterCount('abc'), `3 / ${MAX_INSTRUCTIONS_LENGTH} characters`);
  assert.equal(formatCharacterCount('a'.repeat(500)), `500 / ${MAX_INSTRUCTIONS_LENGTH} characters`);
});

test('validateSettings rejects empty/whitespace display name and over-limit instructions', () => {
  assert.equal(validateSettings({ ...DEFAULT_SETTINGS, displayName: '   ' }).isValid, false);
  assert.match(
    validateSettings({ ...DEFAULT_SETTINGS, displayName: '' }).errors.displayName,
    /cannot be empty/i
  );
  assert.equal(
    validateSettings({ ...DEFAULT_SETTINGS, customInstructions: 'x'.repeat(501) }).isValid,
    false
  );
  assert.equal(
    validateSettings({ ...DEFAULT_SETTINGS, displayName: '  Taylor  ', customInstructions: 'x'.repeat(500) }).isValid,
    true
  );
});

test('settingsEqual ignores surrounding whitespace on displayName and detects every field change', () => {
  assert.equal(
    settingsEqual(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, displayName: '  Alex  ' }),
    true
  );
  assert.equal(settingsEqual(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, displayName: 'Jordan' }), false);
  assert.equal(settingsEqual(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, model: 'deep' }), false);
  assert.equal(settingsEqual(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, creativity: 0.2 }), false);
  assert.equal(settingsEqual(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, replyLength: 'long' }), false);
  assert.equal(settingsEqual(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, customInstructions: 'Be concise' }), false);
  assert.equal(settingsEqual(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, theme: 'dark' }), false);
});

test('loadSettings handles missing, malformed, non-object, and partially corrupted storage', () => {
  const emptyResult = loadSettings(createMemoryStorage());
  assert.deepEqual(emptyResult.settings, DEFAULT_SETTINGS);
  assert.equal(emptyResult.notice, '');

  const badJson = loadSettings(createMemoryStorage({ [STORAGE_KEY]: '{not valid json' }));
  assert.deepEqual(badJson.settings, DEFAULT_SETTINGS);
  assert.ok(badJson.notice.length > 0);

  for (const rawValue of ['[]', '"hello"', '42', 'null', 'true']) {
    const nonObject = loadSettings(createMemoryStorage({ [STORAGE_KEY]: rawValue }));
    assert.deepEqual(nonObject.settings, DEFAULT_SETTINGS);
    assert.ok(nonObject.notice.length > 0);
  }

  const partial = loadSettings(
    createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        displayName: '   ',
        model: 'ultra',
        creativity: '0.7',
        replyLength: 'short',
        customInstructions: 'x'.repeat(600),
        theme: 'dark',
      }),
    })
  );
  assert.equal(partial.settings.displayName, DEFAULT_SETTINGS.displayName);
  assert.equal(partial.settings.model, DEFAULT_SETTINGS.model);
  assert.equal(partial.settings.creativity, DEFAULT_SETTINGS.creativity);
  assert.equal(partial.settings.replyLength, 'short');
  assert.equal(partial.settings.customInstructions.length, 500);
  assert.equal(partial.settings.theme, 'dark');
  assert.ok(partial.notice.length > 0);

  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
  };
  const blocked = loadSettings(throwingStorage);
  assert.deepEqual(blocked.settings, DEFAULT_SETTINGS);
  assert.ok(blocked.notice.length > 0);
});

test('saveSettings validates, trims, persists, and handles storage failures', () => {
  const storage = createMemoryStorage();

  const invalid = saveSettings(storage, { ...DEFAULT_SETTINGS, displayName: '   ' });
  assert.equal(invalid.ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), null);

  const saved = saveSettings(storage, {
    displayName: '  Priya  ',
    model: 'deep',
    creativity: 0.9,
    replyLength: 'long',
    customInstructions: 'Use clear headings.',
    theme: 'dark',
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.settings.displayName, 'Priya');

  const reloaded = loadSettings(storage);
  assert.deepEqual(reloaded.settings, saved.settings);
  assert.equal(reloaded.notice, '');

  const failingStorage = {
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const failed = saveSettings(failingStorage, DEFAULT_SETTINGS);
  assert.equal(failed.ok, false);
  assert.match(failed.error, /could not save/i);

  const reset = resetStorageToDefaults(storage);
  assert.equal(reset.ok, true);
  assert.deepEqual(loadSettings(storage).settings, DEFAULT_SETTINGS);
});

test('interactive UI flow: validation, live previews, theme switch, save, reload, and reset', () => {
  const storage = createMemoryStorage();
  const doc = createMockDocument();
  initApp(doc, storage, { confirm: () => true });

  const el = doc.elements;
  assert.equal(el['save-btn'].disabled, true);
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'light');
  assert.equal(el['greeting-preview'].textContent, 'Hello, Alex! How can I help you today?');

  // Invalid whitespace display name blocks save
  el['display-name'].value = '   ';
  el['settings-form'].dispatchEvent({ type: 'input', target: el['display-name'] });
  assert.equal(el['display-name'].getAttribute('aria-invalid'), 'true');
  assert.equal(el['display-name-error'].hidden, false);
  assert.equal(el['save-btn'].disabled, true);
  assert.equal(el['greeting-preview'].textContent, 'Hello! How can I help you today?');

  el['settings-form'].dispatchEvent({ type: 'submit' });
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(el['display-name'].focused, true);

  // Valid edits enable save and update previews immediately
  el['display-name'].value = '  Maya  ';
  el['settings-form'].dispatchEvent({ type: 'input', target: el['display-name'] });
  assert.equal(el['greeting-preview'].textContent, 'Hello, Maya! How can I help you today?');
  assert.equal(el['display-name'].getAttribute('aria-invalid'), null);
  assert.equal(el['save-btn'].disabled, false);

  el['ai-model'].value = 'swift';
  el['settings-form'].dispatchEvent({ type: 'change', target: el['ai-model'] });
  assert.match(el['ai-model-description'].textContent, /fast/i);

  el.creativity.value = '0.2';
  el['settings-form'].dispatchEvent({ type: 'input', target: el.creativity });
  assert.equal(el['creativity-value'].textContent, '0.2 \u2014 Focused');
  assert.equal(el.creativity.getAttribute('aria-valuetext'), '0.2 \u2014 Focused');

  doc.selectRadio('replyLength', 'long');
  assert.equal(el['reply-length-value'].textContent, 'Long');

  el['custom-instructions'].value = 'a'.repeat(460);
  el['settings-form'].dispatchEvent({ type: 'input', target: el['custom-instructions'] });
  assert.equal(el['instructions-counter'].textContent, '460 / 500 characters');
  assert.equal(el['instructions-counter'].classList.contains('is-near-limit'), true);

  el['custom-instructions'].value = 'a'.repeat(500);
  el['settings-form'].dispatchEvent({ type: 'input', target: el['custom-instructions'] });
  assert.equal(el['instructions-counter'].classList.contains('is-at-limit'), true);

  // Theme switches immediately before saving
  doc.selectRadio('theme', 'dark');
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'dark');
  assert.equal(storage.getItem(STORAGE_KEY), null);

  // Save persists trimmed display name and disables Save
  el['settings-form'].dispatchEvent({ type: 'submit' });
  assert.equal(el['display-name'].value, 'Maya');
  assert.equal(el['save-btn'].disabled, true);
  assert.match(el['status-message'].textContent, /saved/i);

  // Simulated reload restores saved state
  const reloadedDoc = createMockDocument();
  initApp(reloadedDoc, storage, { confirm: () => true });
  assert.equal(reloadedDoc.documentElement.getAttribute('data-theme'), 'dark');
  assert.equal(reloadedDoc.elements['display-name'].value, 'Maya');
  assert.equal(reloadedDoc.elements['ai-model'].value, 'swift');
  assert.equal(reloadedDoc.elements.creativity.value, '0.2');
  assert.equal(reloadedDoc.elements['reply-length-value'].textContent, 'Long');
  assert.equal(reloadedDoc.elements['custom-instructions'].value.length, 500);
  assert.equal(reloadedDoc.elements['save-btn'].disabled, true);

  // Reset confirmation: cancel leaves settings untouched
  reloadedDoc.elements['reset-btn'].dispatchEvent({ type: 'click' });
  assert.equal(reloadedDoc.elements['reset-dialog'].open, true);
  reloadedDoc.elements['cancel-reset-btn'].dispatchEvent({ type: 'click' });
  assert.equal(reloadedDoc.elements['reset-dialog'].open, false);
  assert.equal(reloadedDoc.elements['display-name'].value, 'Maya');
  assert.equal(reloadedDoc.documentElement.getAttribute('data-theme'), 'dark');

  // Reset confirmation: confirm restores defaults and persists them
  reloadedDoc.elements['reset-btn'].dispatchEvent({ type: 'click' });
  reloadedDoc.elements['confirm-reset-btn'].dispatchEvent({ type: 'click' });
  assert.equal(reloadedDoc.elements['reset-dialog'].open, false);
  assert.equal(reloadedDoc.elements['display-name'].value, DEFAULT_SETTINGS.displayName);
  assert.equal(reloadedDoc.elements['ai-model'].value, 'balanced');
  assert.equal(reloadedDoc.documentElement.getAttribute('data-theme'), 'light');
  assert.equal(reloadedDoc.elements['custom-instructions'].value, '');
  assert.equal(reloadedDoc.elements['save-btn'].disabled, true);
  assert.match(reloadedDoc.elements['status-message'].textContent, /reset/i);
  assert.deepEqual(loadSettings(storage).settings, DEFAULT_SETTINGS);
});

test('reset falls back to window.confirm when dialog.showModal is unavailable', () => {
  const storage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify({ ...DEFAULT_SETTINGS, displayName: 'Elena', theme: 'dark' }),
  });

  let confirmResult = false;
  const doc = createMockDocument({ supportDialog: false });
  initApp(doc, storage, { confirm: () => confirmResult });

  doc.elements['reset-btn'].dispatchEvent({ type: 'click' });
  assert.equal(doc.elements['display-name'].value, 'Elena');

  confirmResult = true;
  doc.elements['reset-btn'].dispatchEvent({ type: 'click' });
  assert.equal(doc.elements['display-name'].value, DEFAULT_SETTINGS.displayName);
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'light');
});

test('corrupted localStorage displays recovery notice and restores defaults in UI', () => {
  const storage = createMemoryStorage({ [STORAGE_KEY]: '%%%broken%%%' });
  const doc = createMockDocument();
  initApp(doc, storage, { confirm: () => true });

  assert.equal(doc.elements['recovery-notice'].hidden, false);
  assert.equal(doc.elements['display-name'].value, DEFAULT_SETTINGS.displayName);
  assert.equal(doc.elements['ai-model'].value, 'balanced');
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'light');
});

test('index.html has semantic structure, no inline JS, and Balanced as default', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

  // No inline event handlers like onclick=, onchange=, etc.
  assert.equal(/\son[a-z]+\s*=/i.test(html), false);
  // No inline script body
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), false);
  assert.match(html, /<script src="script\.js" defer><\/script>/);
  // Balanced selected by default
  assert.match(html, /<option value="balanced" selected>Balanced<\/option>/);
  // Required semantic landmarks and attributes
  assert.match(html, /maxlength="500"/);
  assert.match(html, /<label for="display-name">/);
  assert.match(html, /<label for="ai-model">/);
  assert.match(html, /<label for="creativity">/);
  assert.match(html, /<legend>Reply length<\/legend>/);
  assert.match(html, /<label for="custom-instructions">/);
});
