# Kantinen-Swipe

Die Tagesgerichte der Kantinen-Bistros als Kartenstapel, wählbar nach Standort (Frankfurt: Betriebsrestaurant, Campus Bistro, Pavillon; Düsseldorf: Betriebsrestaurant; Hannover: Betriebsrestaurant): rechts wischen ist Like, links wischen ist Nope. Am Ende siehst du alle gelikten Gerichte, gruppiert nach Bistro.

> Die App nutzt inoffiziell eine öffentliche, nicht dokumentierte API. Öffentlich gehostet wird nur die statische Version: Sie fragt die API nach festem Zeitplan ab (siehe unten), nie pro Besucher. Die Seite ist für Suchmaschinen gesperrt und als inoffiziell gekennzeichnet.

## Start

Voraussetzung ist **Node.js ≥ 20**. Es gibt keine Dependencies, `npm install` ist nicht nötig.

```bash
npm start          # oder: node server.js
# → http://localhost:3000
```

Den Port änderst du über `PORT=8080 npm start`.

**Hinter einem HTTP-Proxy** (Firmennetz, Sandbox): Das eingebaute `fetch` von Node beachtet `HTTPS_PROXY` nur mit
`NODE_USE_ENV_PROXY=1` (ab Node 22.21 / 24.5):

```bash
NODE_USE_ENV_PROXY=1 npm start
```

Der Server muss die Upstream-API erreichen können. `UPSTREAM_URL=…` setzt eine andere Adresse (nur für Tests mit einer Fake-API, `test/location.test.js`).

## Statische Version und Hosting

```bash
npm start &              # Server muss laufen
node build-static.js     # -> dist/
```

Das Skript holt die Menüs für Mo–Fr dieser und der nächsten Woche und alle Bilder (mit ImageMagick auf 800 px JPEG verkleinert, ca. 4 MB statt 45 MB). Das Ergebnis ist eine reine Dateisammlung. Die Seite erkennt sie am `data-mode="static"` und liest `data/menu-<standort>-YYYY-MM-DD.json` statt `/api/menu`. Tage ohne API-Antwort stehen in `data/index.json` unter `unavailable` (Hinweis „Der Server der Kantine antwortet nicht.“), `generatedAt` ist der Zeitpunkt des Builds.

Der Build bricht ab, wenn Frankfurt gestört ist (kein Tag geladen oder mehr Tage fehlgeschlagen als gelungen), damit die bestehende Seite online bleibt.

Optionen: `IMG_CACHE=.cache/img` (Bilder aufheben; ein Bild gilt 24 h als aktuell, pro Lauf werden höchstens 15 neu geladen, scheitert das, bleibt das alte), `PUBLIC=1` (`noindex` und `robots.txt`), `DIST=pfad` (anderer Ausgabeordner, für Tests).

### Cloudflare Pages

`.github/workflows/update.yml` baut die Seite und lädt sie per `wrangler pages deploy` hoch (kostenloser Tarif). Bilder liegen zwischen den Läufen im Actions-Cache.

- **Start:** Mo–Fr 9:00–11:59 Uhr Berliner Zeit alle 15 Minuten durch den Worker (unten), bei jedem Push auf `main` und manuell unter *Actions → Speiseplan aktualisieren*. Der Workflow hat bewusst keinen `schedule:`. Läufe überlappen nicht (`concurrency`).
- **Fällt die API aus,** schlägt der Lauf fehl und die zuletzt veröffentlichte Seite bleibt online.
- **Einrichtung (einmalig):** Repository-Secret `CLOUDFLARE_API_TOKEN` (nur *Konto → Cloudflare Pages → Bearbeiten*). Die Konto-ID steht im Workflow.
- **Sicherheit:** Das Repository ist öffentlich, ändern kann nur der Besitzer. Der Workflow startet nie durch Pull Requests oder Issues von Fremden, Actions sind auf Commit-SHAs, `wrangler` auf eine feste Version festgelegt. Sicherheitslücken privat melden (`SECURITY.md`), Fehler und Wünsche als Issue, Pull Requests werden nicht übernommen.
- **Kosten:** Pages Free erlaubt 500 Deployments im Monat, der Zeitplan braucht etwa 260.

### Cloudflare Worker (Zeitgeber und Wächter)

GitHubs `schedule:` startet verspätet oder gar nicht. Deshalb stößt ein Worker (`scheduler/worker.js`, Cron in `wrangler.toml`) den Workflow per `workflow_dispatch` an.

- **Zeitplan:** Cloudflare-Cron kennt nur UTC. Er läuft Mo–Fr 7–10 Uhr UTC (Minute 7, 22, 37, 52), `worker.js` startet nur, wenn es in Berlin 9:00–11:59 Uhr ist. Fenster ändern: `imZeitfenster` in `worker.js`, bei Bedarf `crons` in `wrangler.toml`.
- **Wächter:** Um 12:30 Uhr Berliner Zeit liest er `SITE_URL/data/index.json` und schickt eine Mail (Cloudflare Email Routing, Bindung `MAIL`), wenn der Build nicht von heute ist, die Datei fehlt oder die Seite nicht antwortet.
- **Einrichtung (einmalig):**
  ```bash
  cd scheduler
  npx wrangler secret put GITHUB_TOKEN   # fine-grained PAT, nur dieses Repo, Actions: Read and write
  npx wrangler secret put MAIL_FROM      # Absender auf der Domain mit Email Routing
  npx wrangler secret put MAIL_TO        # bestätigte Zieladresse
  npx wrangler deploy
  ```
  Die Secrets liegen nur bei Cloudflare, nie im Repo. Danach im Actions-Tab prüfen, ob Läufe mit „workflow_dispatch“ ankommen.
- **Startet nichts mehr:** Meist ist der Token abgelaufen (GitHub antwortet 401). Neuen anlegen, `wrangler secret put GITHUB_TOKEN` wiederholen. Fehler stehen unter Workers → `kantinen-swipe-scheduler` → Logs.
- **Deploy von Hand:** Der Workflow deployt den Worker nicht, Änderungen an `scheduler/` brauchen `wrangler deploy`.

## Bedienung

- **Bewerten:** Karte ziehen, Buttons ✗ / ♥ oder ← / →. ↶ (`z`/Backspace) macht die letzte Bewertung rückgängig. Bewertungen liegen pro Tag in `localStorage` (`swipe:YYYY-MM-DD`). Reset fragt über einen eigenen Dialog nach (kein `confirm()`, eingebettete Seiten blockieren es).
- **Datum:** Wochenleiste (Mo–Fr dieser und nächster Woche) oder Datumsauswahl, Standard heute (Europe/Berlin), auch in der URL (`#2026-12-08`).
- **Standort:** Kachel „📍 FFM“ wechselt zwischen Frankfurt, Düsseldorf (DUS) und Hannover (HAN). Beim ersten Besuch fragt der Browser nach dem Standort und wählt die nächste Kantine (höchstens 100 km, sonst Frankfurt). Koordinaten bleiben im Gerät, die manuelle Wahl wird gespeichert (`swipe-location`) und gewinnt.
- **Filter:** „Kategorien“ (Mehrfachwahl, Standard nur Hauptgerichte, `swipe-filter`), „Ernährung“ (Alles, Pescetarisch, Vegetarisch, Vegan, `swipe-diet`) und „▦ Alle“ (Vollbild-Übersicht des Tages, nach Kategorie gruppiert, nach Kalorien sortiert).
- **Reihenfolge:** Der Stapel beginnt mit dem kalorienärmsten Gericht, Gerichte ohne Schätzung kommen ans Ende.
- **Karte:** Chips für Kalorien, Protein und Fett (Schätzung, siehe unten) oder „Nährwerte unbekannt“. Ein Tipp auf die Fläche unter dem Bild öffnet die Detailansicht mit ausgeschriebenen Allergenen und Zusatzstoffen.
- **Übersicht am Ende:** Favoriten nach Bistro gruppiert, ✕ entfernt einen Favoriten (zählt als Nope). Ohne Like erscheinen Vorschläge aus der Umgebung (`public/nearby.js`, Links zu Google Maps, bewusst ohne Entfernungen oder Öffnungszeiten).
- **Design:** 🖥️/☀️/🌙 wechselt System, Hell, Dunkel (`swipe-theme`, bei System nicht gesetzt). 🎨 wählt eines von vier Farbthemen (`swipe-palette`). `theme-init.js` läuft vor dem ersten Zeichnen.
- **Weiteres:** Kurzanleitung beim ersten Besuch (`swipe-intro`), Pull-to-Refresh, Hinweis bei Untätigkeit (nach 7 s poppt Like/Nope auf, jede Eingabe bricht ab), Homescreen-App (auf dem iPhone mit eigenem Speicher). Bei „Bewegung reduzieren“ entfallen die Animationen.
- **Easter Eggs:**
  - *Fettsack-Modus* (`fettsack` tippen oder 5× aufs Datum): nur die schwersten Gerichte, Nope zählt als Like. Bewertungen daraus werden nicht gespeichert.
  - *Tablett-Rush* (🎮, `mahlzeit` oder 5× auf den Fortschrittszähler): Fang-Minispiel mit Combo, Stufen und Bestenliste (`swipe-game-best`, `swipe-game-top`), Code in `public/game.js`. UI-Tests spielen es durch, `GAME_SHOTS=<Ordner> npm test` legt Screenshots ab.

## Endpunkte

| Endpunkt | Beschreibung |
|---|---|
| `GET /api/menu?date=YYYY-MM-DD&location=ffm` | Gerichte des Tages aus allen Bistros des Standorts (`ffm` Standard, `dus`, `han`) mit Preisen, Labels, Allergenen. Ein ausgefallenes Bistro landet in `errors[]`, die anderen kommen trotzdem. Ungültiges Datum (mehr als 31 Tage zurück oder 62 voraus) oder Standort: 400. Alle Bistros ausgefallen: 502. Cache 10 min. |
| `GET /api/image/:restaurantId/:detailId` | Gerichtsbild, nur für Bistros der Whitelist (sonst 400) und nur für Gerichte aus dem Menü (sonst 404). Cache 24 h. |
| alles andere | statische Dateien aus `public/` |

Alle Antworten tragen Sicherheits-Header aus `headers.js` (statisch als `dist/_headers`). Der Server-Cache ist auf 500 Einträge begrenzt.

### Neuen Standort ergänzen

1. Restaurant-ID über `GET <API-Basis>/Restaurant/v1/restaurants` (Basis wie in `server.js`).
2. Screen-ID: `GET /DigitalSignage/v1/screen/<n>/article?restaurantId=<id>&date=…` für `n` durchprobieren, der Screen mit allen Tagesgerichten ist der richtige. Er hängt nicht an `restaurantId`.
3. Eintrag in `locations.js`, Name in `LOCATIONS` (`public/app.js`), Ort in `NEARBY_ORTE` (`public/nearby.js`). Steht in `name` nur ein Slot-Name, `dishFromDescription: true` setzen und Slot-Stichwörter in `CATEGORY_RULES` ergänzen.

### Aufbereitung der Upstream-Daten

- Verworfen: Einträge ohne `articleDetail`, mit `isPageBreak` oder `isRefund` (Pfand).
- Name ist `articleDetail.name` ohne wiederholte Beschreibung. In Düsseldorf und Hannover ist `name` nur der Kassen-Slot, das Gericht steht in `guestDescription` (`dishFromDescription` in `locations.js`).
- Preise (intern/extern) kommen pro Bistro und Tag von `POST /Articles/v1/price`. Die Stufe für extern ist je Standort verschieden (`priceExternLevel` in `locations.js`, IDs unter `GET /Configuration/v1/priceLevels?restaurantId=…`).
- **Ruhetage:** Dauerartikel (Salatbar, Obstsalat, Pommes; Gültigkeit > 14 Tage) liefert die API an jedem Tag. Hat ein Bistro nur solche, gilt es als geschlossen.

### Kategorien

Jedes Gericht hat `category` (Hauptgericht, Suppe, Salat, Beilage, Dessert, Snack, Getränk). Sie wird aus dem Kassen-Slot abgeleitet (`CATEGORY_RULES` in `server.js`, z. B. „Pasta 1 BR / F“ → Hauptgericht, „Tagessuppe“ → Suppe, in Düsseldorf „Kochstudio“/„Manufaktur“/„Klassiker“, in Hannover „Veggie / H“, „Global / H“, „Aktion / H“ → Hauptgericht). Passt keine Regel, entscheidet die Artikelliste (64 → Hauptgericht, 68 → Beilage).

### Ernährungsform

`diet.js` ordnet jedes Gericht als `vegan`, `vegetarisch`, `fisch` oder `fleisch` ein, in dieser Reihenfolge: Label der Kantine, „vegan/veggie/vegetarisch“ im Namen, Fleisch-Stichwort (`MEAT`), Fisch-Stichwort (`FISH`) oder Allergen Fisch/Krebstiere/Weichtiere, sonst „vermutlich vegetarisch“ (`dietGuess: true`, grauer Hinweis). Fehler behebst du mit einem Stichwort in `MEAT` oder `FISH`.

### Nährwerte (Schätzung)

Die API liefert keine Nährwerte. `kcal.js` schätzt **Kalorien, Protein und Fett** per Baukasten: `TERMS` ordnet Begriffen in Name und Beschreibung eine Rolle (Gericht, Hauptkomponente, Sättigungsbeilage, Gemüse, Extra, Süßes, Suppe, Getränk) und je Portion kcal, Protein und Fett zu.

- Hauptgericht = fertiges Gericht + 40 % der Hauptkomponente, oder Hauptkomponente + Beilage, dazu Extras und Gemüse. Es liegt bei 400–1400 kcal, 10–80 g Protein und 5–90 g Fett. Die Werte sind gerundet, das Fett liefert nie mehr Energie als die kcal.
- Passt kein Begriff, ist der Wert `null` (ebenso für Salatbar und Salat nach Gewicht). Es gibt keine Schätzung nach Preis.
- „klein“ im Namen zählt 60 %, „(Groß)“ bei Suppe ×1,6.
- **Grobe Richtwerte (±30 %), keine Herstellerangaben.** Falsche Werte behebst du in `TERMS`, die Reihenfolge der Liste spielt keine Rolle.
- Felder im Menü-JSON: `kcal`, `protein`, `fat` (je `number | null`).

### KI-Nährwerte (optional, OpenRouter)

`llm-nutrition.js` lässt ein Free-Modell von OpenRouter schätzen. Das läuft nur im Build, nie pro Besucher, und der Dev-Server nutzt es nicht.

- **Ergänzen:** Gerichte ohne Baukasten-Wert werden gebündelt gefragt (höchstens 40 je Anfrage, 2 Anfragen je Lauf). Ergebnisse stehen in `.cache/nutrition.json` (im Workflow per `actions/cache`, Ort über `NUTRITION_CACHE`), jedes Gericht wird nur einmal gefragt. Zahlen werden geprüft (kcal 30–2000, Protein/Fett ≤ 150 g). Fehler stoppen den Build nicht.
- **Gegenprobe:** Die KI schätzt auch Gerichte, die der Baukasten kennt (höchstens 4 Anfragen je Lauf, aus mit `KI_VERGLEICH=0`). Der Build-Log zeigt mediane Abweichung und die größten Ausreißer, damit sich `TERMS` gezielt verbessern lässt.
- **KI gewinnt bei starker Abweichung:** Weicht sie bei den kcal um mehr als `KI_SCHWELLE` Prozent ab (Standard 10, `aus` schaltet ab), gelten ihre Werte, das Gericht trägt `nutritionSource: "ki"` und den „KI“-Chip, die Detailansicht erklärt ihn.
- **Einrichten:** GitHub-Secret `OPENROUTER_API_KEY` und Variable `OPENROUTER_MODEL` (Modelle mit `:free`, mehrere kommagetrennt als Fallback bei Drosselung). Fehlt eines, läuft alles ohne KI. Lokal: `OPENROUTER_API_KEY=… OPENROUTER_MODEL=… node build-static.js`.

## Dateien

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
