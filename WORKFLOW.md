# FE-03 Workflow Comparison

This compares `workflow-vague` (`5f4aae1`, 702 insertions, 3 files) and `workflow-precise` (`f51b308`, 2,010 insertions, 4 files). Neither branch was modified or merged.

## Correctness and Validation

In `workflow-vague`, `index.html` uses an inline `<script>` in `<head>` to set the theme. In `script.js`, `validate()` runs only on submit, leaving `saveButton` enabled for an empty display name until submission. `saveSettings()` and `resetSettings()` write to `localStorage` without `try/catch`, and `resetSettings()` resets immediately without confirmation. Creativity runs `0–100` (step `5`, default `40`), with reply lengths `brief`, `balanced`, and `detailed`.

In `workflow-precise`, `index.html` has no inline JavaScript and loads `script.js` with `defer`. `validateSettings()` runs on every render and disables `#save-btn` when invalid or unchanged. All storage calls use `try/catch`. Reset requires confirmation through `<dialog>` (falling back to `window.confirm`). Creativity runs `0.0–1.0` (step `0.1`, default `0.7`), with reply lengths `short`, `medium`, and `long`.

## Accessibility

`workflow-vague` lacks a skip link, omits `role="alert"` on error elements, lacks `aria-live="polite"` on `#preview-greeting` and `#instructions-count`, and uses `<div role="radiogroup">` instead of `<fieldset>`/`<legend>` for reply length and theme.

`workflow-precise` adds a skip link, `<fieldset>`/`<legend>` groups, `role="alert"` errors, `aria-live="polite"` on the greeting preview and character counter, and `aria-valuetext` on `#creativity`. Code review caught low dark-mode contrast on `.btn-danger`, fixed by adding `--danger-solid: #dc2626` for white button text.

## Edge-Case Handling

`workflow-vague` silently resets malformed `localStorage` data to `DEFAULTS` without informing the user, and `normalize()` coerces invalid values quietly. `workflow-precise` checks types strictly in `sanitizeSettings()`, keeps valid fields during partial corruption, truncates stored instructions above 500 characters, and shows `#recovery-notice` on fallback.

## Automated Testing and Verification

`workflow-vague` has no automated tests. `workflow-precise` adds `tests/settings.test.js` (499 lines, zero dependencies, `node:test`).

During Round 2, an AI mistake initially left the suite at **11 passed, 1 failed**: `createMockDocument({ supportDialog: false })` ran `delete resetDialog.showModal;`. Because `showModal` was defined on `MockElement.prototype`, `delete` did not override it, so `initApp` skipped the `window.confirm` fallback. Replacing it with `resetDialog.showModal = undefined;` shadowed the prototype method, yielding **12/12 tests passed**.

Headless Chrome CDP verification passed with zero console or page errors, checking validation, immediate theme switching, reload persistence, reset cancel/confirm, corrupted storage recovery, and desktop (`1280×800`) and mobile (`375×812`) layouts without horizontal overflow.

## Code Structure and Maintainability

`workflow-vague` queries the DOM at module top level, coupling logic and browser state. `workflow-precise` separates pure helpers (`sanitizeSettings`, `validateSettings`, `settingsEqual`, `loadSettings`, `saveSettings`) from `initApp(doc, storage, win)` with delegated `input`/`change` listeners.

## Review Effort and Development Time

Development and review times were not recorded, so no durations are claimed. Round 2 had a larger diff (`2,010` vs. `702` insertions) to review, while automated tests reduced manual regression checking.
