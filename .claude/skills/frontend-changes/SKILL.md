---
name: frontend-changes
description: Changes the UI in public/ (HTML, CSS, JS) mobile first and checks it at 390×844 and 360×740, light/dark, contrast and input methods. Use for every change to public/.
---

# Change the frontend

Files: `public/` (`app.js`, `styles.css`, `index.html`, `theme-init.js` …). Tests: `test/ui.test.js`, `test/contrast.test.js`.

## Steps

1. Implement the change. Desktop stays unchanged unless the user asks for it.
2. Start the server on a free port (`PORT=… npm start`, check the port first with `lsof -iTCP:<port> -sTCP:LISTEN`) and check the view with Playwright:
   - 390×844 and 360×740 with touch emulation, plus landscape
   - light and dark
   - no horizontal scrolling, tap targets ≥ 40×40 px, input fields ≥ 16 px, no overlap
3. Touch, mouse and keyboard (←/→, `z`/Backspace, Esc) must keep working. Visible keyboard focus, no `outline: none` without a replacement.
4. Contrast: text ≥ 4.5:1, icons ≥ 3:1. Add new colors to `test/contrast.test.js`. Fills with white text (`--accent`, `--like`, `--nope-fill`) and text on a surface (`--accent-text`, `--like-text`) are separate variables.
5. `theme-init.js` runs before the first paint, load nothing there.
6. No `confirm()`/`alert()`, use the custom dialog. No details that go stale (opening hours, walking times, distances).
7. Never rename `localStorage` keys (`swipe:YYYY-MM-DD`, `swipe-filter`, `swipe-theme` …).
8. Add a UI test in `test/ui.test.js` (mocked API, no network). Screenshots in `screenshots/` only if the view visibly changes.
9. Run `npm test`. Stop your own server.
