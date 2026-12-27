# Agent instructions

Kantinen-Swipe: vanilla JS, Node ≥ 20, **no dependencies**. UI text, code comments and commit messages are in German. README, `docs/` and `SECURITY.md` are in English (keep documentation in English). This file and the skills are in English.

## Git

- Commits are short and in German, one logical step per commit (see `git log`).
- Do not rewrite pushed, shared commits unless asked.
- **A push to `main` starts the deploy workflow** and publishes the site on Cloudflare Pages. Push only when asked.
- Pull requests are not accepted (public repo, only the owner changes it). Requests and bugs go in as issues.

## Build and test

- There is no linter and no build dependency, `npm install` is not needed. Tests use Node's built-in runner (`node:test`).
- **Run `npm test` before every push. Push only when everything is green.** If a test fails, fix the cause (do not delete or weaken the test) and run again.
- New or changed functions get tests in `test/` (`*.test.js`): logic (`kcal.js`, `diet.js`, server validation) as unit/HTTP tests, UI behavior in `test/ui.test.js` (Playwright with a mocked API, no network). Without Playwright the UI tests are skipped: say so in the final message.
- Start: `npm start` (port via `PORT=…`, default 3000). Check changes in the running server and in the browser (Playwright is preinstalled), not only by reading.
- Behind a proxy: `NODE_USE_ENV_PROXY=1 npm start`. The server must reach the upstream API (address: `UPSTREAM_URL`, or the default in `server.js`).
- Check the static version: start the server, then `node build-static.js` → `dist/` (do not commit). Without network access to the API this cannot be checked: say so, never claim it worked.
- Port 3000 may be taken when other agents run: pick a free port (`lsof -iTCP:<port> -sTCP:LISTEN`) and stop only your own server at the end.

## Rules the code relies on

- The API is unofficial and undocumented. Never query it per visitor: publicly only the static version runs, on a schedule. Do not shorten cache times in `server.js`.
- `/api/image/:restaurantId/:detailId` allows only the bistros in `RESTAURANTS` (whitelist from `locations.js`). Always validate dates and IDs at trust boundaries.
- A failed bistro goes into `errors[]`, the others still come through. Do not cache errors.
- The static version reads `data/menu-<location>-YYYY-MM-DD.json` instead of `/api/menu` (`data-mode="static"`). Every change to the menu JSON or image paths must match in `server.js` **and** `build-static.js`.
- Categories (`CATEGORY_RULES` in `server.js`), diet (`MEAT`/`FISH` in `diet.js`) and nutrition (`TERMS` in `kcal.js`, building blocks: role, kcal, protein and fat per term) are rules of thumb. Fix a wrong classification with a keyword, not with special cases in code. Calorie values stay marked as an estimate (±30 %).
- After changes to categories, diet or calories, update the docs (`docs/nutrition.md`).
- Ratings live in `localStorage` (`swipe:YYYY-MM-DD` with `decisions` and `votes`, `swipe-filter`, `swipe-diet`, `swipe-theme`, `swipe-palette`, `swipe-location`, `swipe-intro`, `swipe-game-best`, `swipe-game-top`, `swipe-stats` (consent: `ja`/`aus`), `swipe-supa` (statistics set up, only for showing 📊)); in `sessionStorage` only `swipe-stats-cache:<location>` (latest statistics, for instant display). Do not rename keys, or user data is lost.
- Anonymous statistics (`public/supa.js`, `supabase/schema.sql`, `docs/statistics.md`): no names, no device ID, no fingerprint, no IP in the data. Data is sent only after consent. The role `anon` never gets direct table access, only vetted functions, and read access only to totals. Change new fields in `submit_*` and in the client at the same time; `schema.sql` must stay re-runnable. Without `config.json` the app must run unchanged.
- No `confirm()`/`alert()`: embedded pages block them, there is a custom dialog.
- The site is marked as unofficial and blocked for search engines (`PUBLIC=1`: `noindex`, `robots.txt`). Do not weaken that.

## Frontend

- Mobile first: every change to `public/` must work on a phone; desktop may change only on request.
- Check changed views at 390×844 and 360×740 with touch emulation and in landscape: no horizontal scrolling, tap targets ≥ 40×40 px, input fields ≥ 16 px font, no overlap.
- Check light and dark. `theme-init.js` must run before the first paint, load nothing in it.
- Contrast: text at least 4.5:1, icons at least 3:1, in light and dark. Fills with white text (`--accent`, `--like`, `--nope-fill`) and text on a surface (`--accent-text`, `--like-text`) are separate variables. `test/contrast.test.js` checks this directly in `styles.css`. Add new colors there, do not use them unchecked.
- No details that go stale or cannot be verified (opening hours, walking times, distances). Menus and selection lists need a visible keyboard focus (no `outline: none` without a replacement).
- Touch, mouse and keyboard (←/→, `z`/Backspace, Esc) must keep working.
- New screenshots in `screenshots/` only if the view visibly changes.

## Workflow `.github/workflows/update.yml`

- Third-party actions stay pinned to commit SHAs, `wrangler` to a fixed version (`deploy/package.json` plus lockfile). The token may appear only in the upload step.
- Never let it react to pull requests or issues from strangers.
- The workflow has no `schedule:`. The schedule (Mon–Fri 9–12 Berlin time, every 15 minutes) comes from the Cloudflare Worker in `scheduler/` via `workflow_dispatch`. Do not remove `workflow_dispatch` from the workflow. Changes to `scheduler/` take effect only after `wrangler deploy` by the owner. Mind the action quotas (500 Cloudflare deployments/month).
- **Do not reintroduce `schedule:`/`cron:` in `update.yml`.** GitHub runs scheduled workflows as whoever last changed them. An agent commit (author `claude`) silenced the schedule (December 2026), and GitHub cron is unreliable anyway. That is what the worker is for.

## Documentation

- New endpoints, files or environment variables go in `docs/` (`api.md`, `files.md`, `hosting.md` for variables).
- Never commit secrets or account tokens.

## Skills

Recurring procedures live as skills in `.claude/skills/<name>/SKILL.md`: `nutrition-categories`, `frontend-changes`, `statistics-changes`, `static-build-check`, `release-check`. The rules in this file still apply; the skills only describe the procedure.

## Wrap-up

- End the final message with one or two lines on what you skipped or did not check.
