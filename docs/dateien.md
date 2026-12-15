# Dateien

```
server.js          Server + Proxy + Cache (node:http, fetch)
headers.js         Sicherheits-Header (Server und `dist/_headers`)
locations.js       Standorte und ihre Restaurants (IDs, Screens)
kcal.js            Schätzung von Kalorien, Protein und Fett (Baukasten)
llm-nutrition.js   Optional: KI-Nährwerte (OpenRouter), nur im Build
diet.js            Einordnung vegan / vegetarisch / Fisch / Fleisch
build-static.js    Erzeugt die statische Snapshot-Version in dist/
test/              Tests (`npm test`, node:test; UI-Tests mit Playwright, API gemockt)
.github/workflows/update.yml  Build + Veröffentlichung auf Cloudflare Pages
.github/dependabot.yml, CODEOWNERS  Action-Updates, Besitzer für Workflow und Sicherheitsdateien
scheduler/         Cloudflare Worker: Zeitgeber und Wächter (worker.js, wrangler.toml)
public/index.html, app.js, styles.css   Markup, Swipe-Logik, Styles (mobile first, Hell/Dunkel)
public/game.js     Minispiel „Tablett-Rush“ (wird erst beim Start geladen)
public/pull-refresh.js  Pull-to-Refresh (nur Touch)
public/nearby.js   Vorschläge aus der Umgebung
public/theme-init.js  Design vor dem ersten Zeichnen
public/favicon.svg, icons/, manifest.webmanifest  App-Icon und Manifest
SECURITY.md        Meldeweg für Sicherheitslücken
screenshots/       Screenshots aus der Abnahme
```
