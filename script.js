const STORAGE_KEY = "atlas-settings";

const MODELS = {
  swift: "Swift",
  balanced: "Balanced",
  deep: "Deep",
};

const LENGTHS = {
  brief: "brief",
  balanced: "balanced",
  detailed: "detailed",
};

const DEFAULTS = {
  displayName: "Atlas",
  model: "balanced",
  creativity: 40,
  replyLength: "balanced",
  instructions: "",
  theme: "light",
};

const form = document.querySelector("#settings-form");
const status = document.querySelector("#form-status");
const saveButton = document.querySelector("#save-button");
const resetButton = document.querySelector("#reset-button");
const greeting = document.querySelector("#preview-greeting");
const meta = document.querySelector("#preview-meta");
const creativityValue = document.querySelector("#creativity-value");
const instructionsCount = document.querySelector("#instructions-count");

const fields = {
  displayName: form.elements.displayName,
  model: form.elements.model,
  creativity: form.elements.creativity,
  instructions: form.elements.instructions,
};

let savedSettings = { ...DEFAULTS };

function clampCreativity(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return DEFAULTS.creativity;
  }
  return Math.min(100, Math.max(0, Math.round(number / 5) * 5));
}

function normalize(settings) {
  const model = Object.prototype.hasOwnProperty.call(MODELS, settings.model)
    ? settings.model
    : DEFAULTS.model;
  const replyLength = Object.prototype.hasOwnProperty.call(LENGTHS, settings.replyLength)
    ? settings.replyLength
    : DEFAULTS.replyLength;
  const theme = settings.theme === "dark" ? "dark" : "light";

  return {
    displayName: String(settings.displayName ?? "").trim().slice(0, 40),
    model,
    creativity: clampCreativity(settings.creativity),
    replyLength,
    instructions: String(settings.instructions ?? "").slice(0, 500),
    theme,
  };
}

function readStoredSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULTS };
    }
    return normalize(parsed);
  } catch (error) {
    return { ...DEFAULTS };
  }
}

function readFormSettings() {
  const selectedLength = form.querySelector('input[name="replyLength"]:checked');
  const selectedTheme = form.querySelector('input[name="theme"]:checked');

  return normalize({
    displayName: fields.displayName.value,
    model: fields.model.value,
    creativity: fields.creativity.value,
    replyLength: selectedLength ? selectedLength.value : DEFAULTS.replyLength,
    instructions: fields.instructions.value,
    theme: selectedTheme ? selectedTheme.value : DEFAULTS.theme,
  });
}

function sameSettings(left, right) {
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

function setRadio(name, value) {
  const match = form.querySelector(`input[name="${name}"][value="${value}"]`);
  if (match) {
    match.checked = true;
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
}

function applySettings(settings) {
  const next = normalize(settings);
  fields.displayName.value = next.displayName;
  fields.model.value = next.model;
  fields.creativity.value = String(next.creativity);
  fields.instructions.value = next.instructions;
  setRadio("replyLength", next.replyLength);
  setRadio("theme", next.theme);
  applyTheme(next.theme);
  render();
}

function render() {
  const current = readFormSettings();
  const name = current.displayName || "your assistant";

  greeting.textContent = `Hello, I'm ${name}.`;
  meta.textContent = `${MODELS[current.model]} model · ${LENGTHS[current.replyLength]} replies · creativity ${current.creativity}`;
  creativityValue.textContent = String(current.creativity);
  fields.creativity.setAttribute("aria-valuenow", String(current.creativity));
  instructionsCount.textContent = `${current.instructions.length} / 500`;

  saveButton.disabled = sameSettings(current, savedSettings);
  resetButton.disabled = sameSettings(current, DEFAULTS);
}

function setFieldError(input, errorElement, message) {
  if (!message) {
    input.removeAttribute("aria-invalid");
    errorElement.hidden = true;
    errorElement.textContent = "";
    return;
  }

  input.setAttribute("aria-invalid", "true");
  errorElement.hidden = false;
  errorElement.textContent = message;
}

function clearErrors() {
  setFieldError(fields.displayName, document.querySelector("#display-name-error"), "");
  setFieldError(fields.instructions, document.querySelector("#instructions-error"), "");
}

function validate(settings) {
  const nameError = document.querySelector("#display-name-error");
  const instructionsError = document.querySelector("#instructions-error");
  let valid = true;

  if (!settings.displayName) {
    setFieldError(fields.displayName, nameError, "Enter a display name.");
    valid = false;
  } else {
    setFieldError(fields.displayName, nameError, "");
  }

  if (fields.instructions.value.length > 500) {
    setFieldError(fields.instructions, instructionsError, "Keep instructions to 500 characters or fewer.");
    valid = false;
  } else {
    setFieldError(fields.instructions, instructionsError, "");
  }

  return valid;
}

function setStatus(message, tone) {
  status.textContent = message;
  if (tone) {
    status.dataset.tone = tone;
  } else {
    delete status.dataset.tone;
  }
}

function saveSettings(event) {
  event.preventDefault();
  const current = readFormSettings();

  if (!validate(current)) {
    setStatus("Fix the highlighted fields, then save again.", "error");
    const invalid = form.querySelector("[aria-invalid='true']");
    if (invalid) {
      invalid.focus();
    }
    return;
  }

  clearErrors();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  savedSettings = current;
  applyTheme(current.theme);
  render();
  setStatus("Settings saved on this device.", "saved");
}

function resetSettings(event) {
  event.preventDefault();
  clearErrors();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULTS));
  savedSettings = { ...DEFAULTS };
  applySettings(DEFAULTS);
  setStatus("Defaults restored.", "saved");
}

form.addEventListener("submit", saveSettings);
form.addEventListener("reset", resetSettings);
form.addEventListener("input", () => {
  setStatus("");
  const current = readFormSettings();
  if (current.displayName) {
    setFieldError(fields.displayName, document.querySelector("#display-name-error"), "");
  }
  applyTheme(current.theme);
  render();
});

savedSettings = readStoredSettings();
applySettings(savedSettings);
