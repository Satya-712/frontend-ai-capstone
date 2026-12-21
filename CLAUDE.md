# Project Instructions

## Project
Frontend AI Engineering Capstone.

## Technology Stack
- HTML5
- CSS3
- JavaScript
- React
- TypeScript
- Node.js

## Coding Conventions
- Write clean, readable, maintainable code.
- Use functional React components and hooks.
- Prefer TypeScript for type safety.
- Use meaningful variable and function names.
- Keep components reusable and modular.
- Follow responsive design principles.
- Handle errors gracefully.
- Avoid unnecessary dependencies.

## AI Assistant Rules
- Explain important code changes.
- Inspect existing files before modifying them.
- Do not delete existing functionality without permission.
- Follow Conventional Commits for Git messages.
- Keep README documentation updated.

## Frontend Rules (Lessons from FE-03)
- **No inline JavaScript and guarded storage**: Load scripts with `defer` and avoid inline `<script>` blocks or `on*=` attributes. Wrap all `localStorage` calls in `try/catch`, validate parsed shapes and field types strictly (do not coerce non-numbers or blank strings), and show a non-blocking notice when falling back to defaults.
- **Live validation and confirmed resets**: Run validation on every input change, disable Submit when settings are invalid or unchanged, set `aria-invalid="true"` with `role="alert"` error text, and confirm destructive actions (such as Reset) with a native `<dialog>` (falling back to `window.confirm` if `showModal` is unavailable).
- **Accessible controls and dual-theme contrast**: Associate every input with `<label for>`, use native `<fieldset>`/`<legend>` for radio groups, include a skip link and `:focus-visible` outlines on custom-styled controls, and verify at least 4.5:1 contrast in both light and dark themes (use dedicated solid button tokens such as `--danger-solid` in dark mode).
- **Testable separation of logic and DOM**: Keep pure validation, normalization, comparison, and storage helpers separate from DOM initialization (`initApp(doc, storage, win)`) so core logic and UI flows run under `node:test` with zero external dependencies, then verify rendered behavior across desktop and mobile viewports.
- **Mocking prototype methods safely**: In DOM test doubles, disable prototype methods with `instance.method = undefined` instead of `delete instance.method` so prototype lookup is shadowed accurately.
