# Files

```
server.js          Server + proxy + cache (node:http, fetch)
headers.js         Security headers (server and `dist/_headers`)
locations.js       Locations and their restaurants (IDs, screens)
kcal.js            Estimates calories, protein and fat (building blocks)
llm-nutrition.js   Optional: AI nutrition (OpenRouter), build only
diet.js            Classifies vegan / vegetarian / fish / meat
build-static.js    Creates the static snapshot version in dist/
test/              Tests (`npm test`, node:test; UI tests with Playwright, API mocked)
.github/workflows/update.yml  Build + publish to Cloudflare Pages
.github/dependabot.yml, CODEOWNERS  Action and wrangler updates, owners of workflow and security files
.github/workflows/ci.yml  tests for pull requests (no secrets)
deploy/            pinned wrangler for the upload (package.json, lockfile)
scheduler/         Cloudflare Worker: timer and watchdog (worker.js, wrangler.toml)
public/index.html, app.js, styles.css   Markup, swipe logic, styles (mobile first, light/dark)
public/game.js     Minigame "Tablett-Rush" (loaded only on start)
public/supa.js     Anonymous statistics client (Supabase RPC via fetch, no SDK); off without config.json
public/stats.html, stats-page.js  Public statistics page
supabase/schema.sql  Tables, RLS and functions for the statistics (run once in Supabase)
public/pull-refresh.js  Pull-to-refresh (touch only)
public/nearby.js   Suggestions from the surroundings
public/theme-init.js  Theme before the first paint
public/favicon.svg, icons/, manifest.webmanifest  App icon and manifest
SECURITY.md        How to report vulnerabilities
screenshots/       Screenshots from acceptance checks
```
