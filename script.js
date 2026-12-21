'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    const start = () => api.initApp(document, safeGetWindowStorage(window), window);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    } else {
      start();
    }
  }

  function safeGetWindowStorage(win) {
    try {
      return win.localStorage;
    } catch {
      return null;
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const STORAGE_KEY = 'ai_assistant_settings_v1';
  const MAX_INSTRUCTIONS_LENGTH = 500;

  const ALLOWED_MODELS = Object.freeze(['swift', 'balanced', 'deep']);
  const ALLOWED_REPLY_LENGTHS = Object.freeze(['short', 'medium', 'long']);
  const ALLOWED_THEMES = Object.freeze(['light', 'dark']);

  const MODEL_DESCRIPTIONS = Object.freeze({
    swift: 'Fast, concise responses ideal for quick questions and drafts.',
    balanced: 'Balanced speed and reasoning quality for everyday tasks.',
    deep: 'Deeper analysis and multi-step reasoning for complex problems.',
  });

  const REPLY_LENGTH_LABELS = Object.freeze({
    short: 'Short',
    medium: 'Medium',
    long: 'Long',
  });

  const DEFAULT_SETTINGS = Object.freeze({
    displayName: 'Alex',
    model: 'balanced',
    creativity: 0.7,
    replyLength: 'medium',
    customInstructions: '',
    theme: 'light',
  });

  function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function clampCreativity(value) {
    return Math.round(Math.min(1, Math.max(0, value)) * 10) / 10;
  }

  function getCreativityLabel(value) {
    const normalized = clampCreativity(value);
    if (normalized <= 0.2) return 'Focused';
    if (normalized <= 0.5) return 'Moderate';
    if (normalized <= 0.8) return 'Creative';
    return 'Expressive';
  }

  function formatCreativityValue(value) {
    const normalized = clampCreativity(value);
    return `${normalized.toFixed(1)} \u2014 ${getCreativityLabel(normalized)}`;
  }

  function formatGreeting(displayName) {
    const trimmed = typeof displayName === 'string' ? displayName.trim() : '';
    if (!trimmed) {
      return 'Hello! How can I help you today?';
    }
    return `Hello, ${trimmed}! How can I help you today?`;
  }

  function formatCharacterCount(text) {
    const length = typeof text === 'string' ? text.length : 0;
    return `${length} / ${MAX_INSTRUCTIONS_LENGTH} characters`;
  }

  function sanitizeSettings(raw) {
    if (!isPlainObject(raw)) {
      return { settings: { ...DEFAULT_SETTINGS }, recovered: true };
    }

    let recovered = false;
    const result = { ...DEFAULT_SETTINGS };

    if (typeof raw.displayName === 'string' && raw.displayName.trim().length > 0) {
      result.displayName = raw.displayName.trim();
    } else {
      recovered = true;
    }

    if (typeof raw.model === 'string' && ALLOWED_MODELS.includes(raw.model)) {
      result.model = raw.model;
    } else {
      recovered = true;
    }

    if (typeof raw.creativity === 'number' && Number.isFinite(raw.creativity) && raw.creativity >= 0 && raw.creativity <= 1) {
      result.creativity = clampCreativity(raw.creativity);
    } else {
      recovered = true;
    }

    if (typeof raw.replyLength === 'string' && ALLOWED_REPLY_LENGTHS.includes(raw.replyLength)) {
      result.replyLength = raw.replyLength;
    } else {
      recovered = true;
    }

    if (typeof raw.customInstructions === 'string') {
      if (raw.customInstructions.length > MAX_INSTRUCTIONS_LENGTH) {
        result.customInstructions = raw.customInstructions.slice(0, MAX_INSTRUCTIONS_LENGTH);
        recovered = true;
      } else {
        result.customInstructions = raw.customInstructions;
      }
    } else {
      recovered = true;
    }

    if (typeof raw.theme === 'string' && ALLOWED_THEMES.includes(raw.theme)) {
      result.theme = raw.theme;
    } else {
      recovered = true;
    }

    return { settings: result, recovered };
  }

  function validateSettings(draft) {
    const errors = {};
    const trimmedName = typeof draft.displayName === 'string' ? draft.displayName.trim() : '';

    if (trimmedName.length === 0) {
      errors.displayName = 'Display name cannot be empty.';
    }

    const instructions = typeof draft.customInstructions === 'string' ? draft.customInstructions : '';
    if (instructions.length > MAX_INSTRUCTIONS_LENGTH) {
      errors.customInstructions = `Custom instructions must be ${MAX_INSTRUCTIONS_LENGTH} characters or fewer.`;
    }

    return {
      isValid: Object.keys(errors).length === 0,
      errors,
    };
  }

  function normalizeForComparison(settings) {
    return {
      displayName: typeof settings.displayName === 'string' ? settings.displayName.trim() : '',
      model: ALLOWED_MODELS.includes(settings.model) ? settings.model : DEFAULT_SETTINGS.model,
      creativity:
        typeof settings.creativity === 'number' && Number.isFinite(settings.creativity)
          ? clampCreativity(settings.creativity)
          : DEFAULT_SETTINGS.creativity,
      replyLength: ALLOWED_REPLY_LENGTHS.includes(settings.replyLength)
        ? settings.replyLength
        : DEFAULT_SETTINGS.replyLength,
      customInstructions:
        typeof settings.customInstructions === 'string' ? settings.customInstructions : '',
      theme: ALLOWED_THEMES.includes(settings.theme) ? settings.theme : DEFAULT_SETTINGS.theme,
    };
  }

  function settingsEqual(a, b) {
    const first = normalizeForComparison(a);
    const second = normalizeForComparison(b);
    return (
      first.displayName === second.displayName &&
      first.model === second.model &&
      first.creativity === second.creativity &&
      first.replyLength === second.replyLength &&
      first.customInstructions === second.customInstructions &&
      first.theme === second.theme
    );
  }

  function loadSettings(storage) {
    if (!storage || typeof storage.getItem !== 'function') {
      return { settings: { ...DEFAULT_SETTINGS }, notice: '' };
    }

    let rawText;
    try {
      rawText = storage.getItem(STORAGE_KEY);
    } catch {
      return {
        settings: { ...DEFAULT_SETTINGS },
        notice: 'Browser storage is unavailable. Default settings are loaded for this session.',
      };
    }

    if (rawText === null || rawText === '') {
      return { settings: { ...DEFAULT_SETTINGS }, notice: '' };
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        settings: { ...DEFAULT_SETTINGS },
        notice: 'Saved settings could not be read and were restored to defaults.',
      };
    }

    const { settings, recovered } = sanitizeSettings(parsed);
    return {
      settings,
      notice: recovered
        ? 'Some saved settings were invalid and have been replaced with default values.'
        : '',
    };
  }

  function saveSettings(storage, settings) {
    const validation = validateSettings(settings);
    if (!validation.isValid) {
      return { ok: false, error: 'Fix validation errors before saving.', validation };
    }

    const clean = sanitizeSettings({
      ...settings,
      displayName: settings.displayName.trim(),
    }).settings;

    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: false, error: 'Browser storage is unavailable. Changes could not be saved.' };
    }

    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(clean));
      return { ok: true, settings: clean };
    } catch {
      return { ok: false, error: 'Could not save settings to browser storage.' };
    }
  }

  function resetStorageToDefaults(storage) {
    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: false, error: 'Browser storage is unavailable. Defaults applied for this session.' };
    }

    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS));
      return { ok: true, settings: { ...DEFAULT_SETTINGS } };
    } catch {
      return { ok: false, error: 'Defaults applied, but browser storage could not be updated.' };
    }
  }

  function initApp(doc, storage, win) {
    const form = doc.getElementById('settings-form');
    if (!form) return null;

    const elements = {
      root: doc.documentElement,
      form,
      displayName: doc.getElementById('display-name'),
      displayNameError: doc.getElementById('display-name-error'),
      greetingPreview: doc.getElementById('greeting-preview'),
      model: doc.getElementById('ai-model'),
      modelDescription: doc.getElementById('ai-model-description'),
      creativity: doc.getElementById('creativity'),
      creativityValue: doc.getElementById('creativity-value'),
      replyLengthValue: doc.getElementById('reply-length-value'),
      customInstructions: doc.getElementById('custom-instructions'),
      instructionsCounter: doc.getElementById('instructions-counter'),
      instructionsError: doc.getElementById('instructions-error'),
      saveBtn: doc.getElementById('save-btn'),
      resetBtn: doc.getElementById('reset-btn'),
      saveStateIndicator: doc.getElementById('save-state-indicator'),
      statusMessage: doc.getElementById('status-message'),
      recoveryNotice: doc.getElementById('recovery-notice'),
      resetDialog: doc.getElementById('reset-dialog'),
      cancelResetBtn: doc.getElementById('cancel-reset-btn'),
      confirmResetBtn: doc.getElementById('confirm-reset-btn'),
    };

    const initialLoad = loadSettings(storage);
    let savedSettings = { ...initialLoad.settings };
    let draftSettings = { ...initialLoad.settings };
    let statusOverride = null;

    if (initialLoad.notice && elements.recoveryNotice) {
      elements.recoveryNotice.textContent = initialLoad.notice;
      elements.recoveryNotice.hidden = false;
    }

    function applyTheme(theme) {
      const validTheme = ALLOWED_THEMES.includes(theme) ? theme : DEFAULT_SETTINGS.theme;
      elements.root.setAttribute('data-theme', validTheme);
    }

    function setRadioValue(name, value) {
      const selector = `input[name="${name}"][value="${value}"]`;
      const radio = form.querySelector(selector);
      if (radio) {
        radio.checked = true;
      }
    }

    function getRadioValue(name, fallback) {
      const checked = form.querySelector(`input[name="${name}"]:checked`);
      return checked ? checked.value : fallback;
    }

    function writeFormValues(settings) {
      elements.displayName.value = settings.displayName;
      elements.model.value = settings.model;
      elements.creativity.value = String(settings.creativity);
      setRadioValue('replyLength', settings.replyLength);
      elements.customInstructions.value = settings.customInstructions;
      setRadioValue('theme', settings.theme);
    }

    function readDraftFromForm() {
      const parsedCreativity = Number(elements.creativity.value);
      return {
        displayName: elements.displayName.value,
        model: elements.model.value,
        creativity: Number.isFinite(parsedCreativity)
          ? clampCreativity(parsedCreativity)
          : DEFAULT_SETTINGS.creativity,
        replyLength: getRadioValue('replyLength', DEFAULT_SETTINGS.replyLength),
        customInstructions: elements.customInstructions.value,
        theme: getRadioValue('theme', DEFAULT_SETTINGS.theme),
      };
    }

    function setFieldError(inputEl, errorEl, message) {
      if (message) {
        inputEl.setAttribute('aria-invalid', 'true');
        errorEl.textContent = message;
        errorEl.hidden = false;
      } else {
        inputEl.removeAttribute('aria-invalid');
        errorEl.textContent = '';
        errorEl.hidden = true;
      }
    }

    function updateStatus(tone, text) {
      elements.saveStateIndicator.classList.remove('is-dirty', 'is-error');
      if (tone === 'dirty') {
        elements.saveStateIndicator.classList.add('is-dirty');
      } else if (tone === 'error') {
        elements.saveStateIndicator.classList.add('is-error');
      }
      elements.statusMessage.textContent = text;
    }

    function render() {
      applyTheme(draftSettings.theme);

      elements.greetingPreview.textContent = formatGreeting(draftSettings.displayName);
      elements.modelDescription.textContent =
        MODEL_DESCRIPTIONS[draftSettings.model] || MODEL_DESCRIPTIONS.balanced;
      const creativityText = formatCreativityValue(draftSettings.creativity);
      elements.creativityValue.textContent = creativityText;
      elements.creativity.setAttribute('aria-valuetext', creativityText);
      elements.replyLengthValue.textContent =
        REPLY_LENGTH_LABELS[draftSettings.replyLength] || REPLY_LENGTH_LABELS.medium;

      const instructionsLength = draftSettings.customInstructions.length;
      elements.instructionsCounter.textContent = formatCharacterCount(draftSettings.customInstructions);
      elements.instructionsCounter.classList.toggle(
        'is-near-limit',
        instructionsLength >= 450 && instructionsLength < MAX_INSTRUCTIONS_LENGTH
      );
      elements.instructionsCounter.classList.toggle(
        'is-at-limit',
        instructionsLength >= MAX_INSTRUCTIONS_LENGTH
      );

      const validation = validateSettings(draftSettings);
      setFieldError(elements.displayName, elements.displayNameError, validation.errors.displayName || '');
      setFieldError(
        elements.customInstructions,
        elements.instructionsError,
        validation.errors.customInstructions || ''
      );

      const isDirty = !settingsEqual(draftSettings, savedSettings);
      elements.saveBtn.disabled = !isDirty || !validation.isValid;

      if (statusOverride) {
        updateStatus(statusOverride.tone, statusOverride.text);
      } else if (!validation.isValid) {
        updateStatus('error', 'Fix highlighted errors before saving.');
      } else if (isDirty) {
        updateStatus('dirty', 'You have unsaved changes.');
      } else {
        updateStatus('saved', 'All changes saved locally.');
      }
    }

    function handleFieldInteraction(event) {
      const target = event.target;
      if (event.type === 'change' && target && (target.type === 'text' || target.tagName === 'TEXTAREA')) {
        return;
      }
      statusOverride = null;
      draftSettings = readDraftFromForm();
      render();
    }

    function handleSubmit(event) {
      event.preventDefault();
      draftSettings = readDraftFromForm();

      const result = saveSettings(storage, draftSettings);
      if (!result.ok) {
        statusOverride = { tone: 'error', text: result.error };
        render();
        if (result.validation && result.validation.errors.displayName) {
          elements.displayName.focus();
        } else if (result.validation && result.validation.errors.customInstructions) {
          elements.customInstructions.focus();
        }
        return;
      }

      savedSettings = { ...result.settings };
      draftSettings = { ...result.settings };
      elements.displayName.value = result.settings.displayName;
      if (elements.recoveryNotice) {
        elements.recoveryNotice.hidden = true;
      }
      statusOverride = { tone: 'saved', text: 'Settings saved to local storage.' };
      render();
    }

    function performReset() {
      const result = resetStorageToDefaults(storage);
      savedSettings = { ...DEFAULT_SETTINGS };
      draftSettings = { ...DEFAULT_SETTINGS };
      writeFormValues(DEFAULT_SETTINGS);
      if (elements.recoveryNotice) {
        elements.recoveryNotice.hidden = true;
      }
      statusOverride = result.ok
        ? { tone: 'saved', text: 'Settings reset to defaults.' }
        : { tone: 'error', text: result.error };
      render();
    }

    function openResetConfirmation() {
      const dialog = elements.resetDialog;
      if (dialog && typeof dialog.showModal === 'function') {
        dialog.showModal();
        if (elements.cancelResetBtn) {
          elements.cancelResetBtn.focus();
        }
        return;
      }

      if (win && typeof win.confirm === 'function') {
        const confirmed = win.confirm('Reset all AI Assistant settings to their default values?');
        if (confirmed) {
          performReset();
        }
      }
    }

    function closeResetDialog() {
      const dialog = elements.resetDialog;
      if (dialog && dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      }
      elements.resetBtn.focus();
    }

    form.addEventListener('input', handleFieldInteraction);
    form.addEventListener('change', handleFieldInteraction);
    form.addEventListener('submit', handleSubmit);
    elements.resetBtn.addEventListener('click', openResetConfirmation);

    if (elements.cancelResetBtn) {
      elements.cancelResetBtn.addEventListener('click', closeResetDialog);
    }

    if (elements.confirmResetBtn) {
      elements.confirmResetBtn.addEventListener('click', function () {
        if (elements.resetDialog && elements.resetDialog.open && typeof elements.resetDialog.close === 'function') {
          elements.resetDialog.close();
        }
        performReset();
        elements.resetBtn.focus();
      });
    }

    if (elements.resetDialog) {
      elements.resetDialog.addEventListener('cancel', function (event) {
        event.preventDefault();
        closeResetDialog();
      });
      elements.resetDialog.addEventListener('click', function (event) {
        if (event.target === elements.resetDialog) {
          closeResetDialog();
        }
      });
    }

    writeFormValues(draftSettings);
    render();

    return {
      getState: () => ({
        saved: { ...savedSettings },
        draft: { ...draftSettings },
      }),
      performReset,
    };
  }

  return {
    STORAGE_KEY,
    MAX_INSTRUCTIONS_LENGTH,
    ALLOWED_MODELS,
    ALLOWED_REPLY_LENGTHS,
    ALLOWED_THEMES,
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
  };
});
