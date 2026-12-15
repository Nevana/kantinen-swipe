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

## Statische Snapshot-Version (Hosting ohne Server)

```bash
npm start &              # Server muss laufen
node build-static.js     # -> dist/
```

Das Skript holt die Menüs für Mo–Fr dieser und der nächsten Woche und lädt alle Bilder. Mit ImageMagick (`convert`) werden die Bilder auf 800 px JPEG verkleinert (ca. 4 MB statt 45 MB). Ergebnis ist eine reine Dateisammlung, die überall als statische Seite läuft. Pro Standort gibt es eigene Dateien. Die Seite merkt das am `data-mode="static"` und liest `data/menu-<standort>-YYYY-MM-DD.json` (z. B. `menu-dus-2026-12-09.json`) statt `/api/menu`. Fehlt Frankfurt komplett, bricht der Build ab. Tage, an denen die API nicht geantwortet hat (HTTP-Fehler oder alle Bistros in `errors[]`), stehen in `data/index.json` unter `unavailable`; die Seite zeigt dort „Der Server der Kantine antwortet nicht.“ statt „Für diesen Tag gibt es keine Gerichte“. Dasselbe zeigt die Server-Version, wenn `/api/menu` mit 502 antwortet. Oben steht der Stand des Snapshots. Neue Speisepläne erscheinen erst nach einem erneuten Build.

Weitere Optionen: `IMG_CACHE=.cache/img` hebt die verkleinerten Bilder auf, spätere Läufe laden nur neue Bilder. Weil die Kantine Fotos manchmal unter derselben ID austauscht, gilt ein Bild im Cache nur 24 Stunden als aktuell. Danach wird es neu geladen, pro Lauf aber höchstens 15 Bilder, die übrigen kommen weiter aus dem Cache. Scheitert das Neuladen, bleibt das alte Bild. Wann welches Bild geladen wurde, steht in `fetched.json` im Cache-Ordner. `PUBLIC=1` sperrt die Seite für Suchmaschinen (`noindex` und `robots.txt`). `DIST=pfad` schreibt in einen anderen Ordner als `dist/` (für Tests, `test/build.test.js`). Ist die API für Frankfurt (Standard-Standort) gestört, bricht das Skript mit Fehler ab, damit die bestehende Seite online bleibt und nicht durch eine leere ersetzt wird: wenn kein Frankfurter Tag geladen wurde oder mehr Tage fehlschlagen als gelingen. Ein Tag, an dem jedes Bistro einen Fehler meldet, zählt dabei als fehlgeschlagen und landet nicht als leerer Tag auf der Seite.

## Öffentliches Hosting: Cloudflare Pages mit automatischer Aktualisierung

Veröffentlicht wird auf Cloudflare Pages (kostenloser Tarif).

`.github/workflows/update.yml` baut die statische Version und lädt sie per `wrangler pages deploy` zu Cloudflare Pages hoch:

- **Zeitplan:** Der Workflow hat keinen eigenen Zeitplan (GitHub-Cron war unzuverlässig). Ein Cloudflare Worker startet ihn Mo–Fr von 9:00 bis 11:59 Uhr Berliner Zeit alle 15 Minuten, siehe „Zuverlässiger Zeitgeber“ unten. Sonst läuft nichts, auch nicht am Wochenende.
- **Außerdem:** bei jedem Push auf `main` und manuell unter *Actions → Speiseplan aktualisieren → Run workflow*.
- **Bilder** werden zwischen den Läufen im Actions-Cache aufgehoben. Pro Lauf werden neue Bilder geladen und höchstens 15 Bilder aufgefrischt, die älter als einen Tag sind (ausgetauschte Fotos). Neue Fotos zu Tagesgerichten stellt die Kantine oft erst im Lauf des Vormittags ein. Sie erscheinen beim nächsten Lauf.
- **Läuft der Zeitplan nicht** (im Actions-Tab keine Läufe mit „workflow_dispatch“ zwischen 9 und 12 Uhr): Worker-Logs in Cloudflare prüfen, meist ist der GitHub-Token abgelaufen (siehe unten).
- **Fällt die API aus,** schlägt der Lauf fehl und die zuletzt veröffentlichte Seite bleibt online.

Einrichtung (einmalig): Im Repository unter *Settings → Secrets and variables → Actions → New repository secret* das Secret `CLOUDFLARE_API_TOKEN` anlegen. Der Token braucht nur die Berechtigung *Konto → Cloudflare Pages → Bearbeiten*. Die Konto-ID steht im Workflow.

Sicherheit: Das Repository ist öffentlich. Ändern kann es nur der Besitzer. Der Workflow startet nur per `workflow_dispatch` (Worker oder von Hand) oder bei Push auf `main`, nie durch Pull Requests oder Issues von Fremden. Alle fremden Actions sind auf Commit-SHAs festgelegt, `wrangler` auf eine feste Version. Dependabot hält die Actions aktuell. Sicherheitslücken bitte privat melden, siehe `SECURITY.md`. Fehler und Wünsche bitte als Issue, Pull Requests werden nicht übernommen.

Kosten: Cloudflare Pages Free hat 500 Deployments pro Monat, der Zeitplan braucht etwa 260. Für private Repositories gibt es 2.000 freie Actions-Minuten im Monat, der Zeitplan braucht deutlich weniger. Ohne hinterlegte Zahlungsart wird bei beiden nichts abgerechnet.

Intervall oder Zeitfenster ändern: in `scheduler/wrangler.toml` (Cron, UTC) und `scheduler/worker.js` (Berliner Stunden), danach `wrangler deploy` (siehe unten).

## Zuverlässiger Zeitgeber: Cloudflare Worker

Der Zeitplan von GitHub (`schedule:`) startet verspätet oder gar nicht. Deshalb stößt ein Cloudflare Worker (kostenloser Tarif) den Workflow per API an (`workflow_dispatch`). Einen `schedule:` in `update.yml` gibt es nicht mehr. Läufe überlappen sich nicht, dafür sorgt `concurrency`.

- **Dateien:** `scheduler/worker.js` (ein `scheduled`-Handler, keine öffentliche URL) und `scheduler/wrangler.toml` (Cron, Repo, Workflow, Branch). Cloudflare-Cron kennt nur UTC. Der Cron läuft deshalb Mo–Fr 7–10 Uhr UTC (Minute 7, 22, 37, 52) und `worker.js` startet nur, wenn es in Berlin zwischen 9:00 und 11:59 Uhr ist (Sommer- und Winterzeit). Ergibt etwa 260 Läufe im Monat. Das Fenster ändern: `imZeitfenster` in `worker.js` (Stunden) und bei Bedarf `crons` in `wrangler.toml`.
- **Secret `GITHUB_TOKEN`:** fine-grained Personal Access Token, nur für dieses Repository, Berechtigung *Actions: Read and write*, mit Ablaufdatum. Er liegt nur als Worker-Secret bei Cloudflare (nicht in GitHub-Secrets, nicht in `wrangler.toml`, nicht im Repo). Alternativ im Dashboard: Workers → `kantinen-swipe-scheduler` → Settings → Variables and Secrets → Typ „Secret“.
- **Einrichtung (einmalig):**
  ```bash
  cd scheduler
  npx wrangler secret put GITHUB_TOKEN
  npx wrangler deploy
  ```
  Danach im Actions-Tab prüfen, ob Läufe mit „workflow_dispatch“ ankommen.
- **Wächter (Mail bei veralteter Seite):** Ein zweiter Cron (`30 10,11 * * 1-5` UTC, `worker.js` prüft die Berliner Stunde) läuft einmal um 12:30 Uhr Berliner Zeit. Er liest `SITE_URL/data/index.json` (das Feld `generatedAt` ist der Zeitpunkt des letzten Builds, einen eigenen Endpunkt braucht es nicht) und schickt eine Mail, wenn der Build nicht von heute ist, die Datei fehlt oder die Seite nicht antwortet. Das deckt fehlgeschlagene Läufe, einen ausgefallenen Worker und einen abgelaufenen Token ab. Der Build läuft nur Mo–Fr 9–12 Uhr, deshalb gilt „von heute“ statt „jünger als 24 Stunden“ (am Montagmorgen wäre der Freitags-Build sonst schon alt). Die Mail geht über Cloudflare Email Routing (Bindung `MAIL` in `wrangler.toml`). Einrichtung: Im Cloudflare-Dashboard bei deiner Domain Email Routing aktivieren und deine Mailadresse als Ziel hinzufügen und bestätigen. Dann `npx wrangler secret put MAIL_FROM` (Absender, eine Adresse auf dieser Domain, z. B. `wacht@deine-domain.de`) und `npx wrangler secret put MAIL_TO` (deine bestätigte Adresse) und `npx wrangler deploy`. Die Adressen liegen nur als Worker-Secrets, nicht im öffentlichen Repo. Fehlt etwas, steht der Fehler in den Worker-Logs. Ohne Secrets passiert sonst nichts.
- **Der Token läuft ab:** Dann antwortet GitHub mit 401 und es startet nichts mehr. Neuen Token anlegen und `wrangler secret put GITHUB_TOKEN` wiederholen. Fehler stehen im Cloudflare-Dashboard unter Workers → `kantinen-swipe-scheduler` → Logs.
- **Der Worker wird nicht durch den Workflow deployt,** sondern von Hand. Änderungen an `scheduler/` brauchen ein erneutes `wrangler deploy`.

## Bedienung

- Das Datum wählst du oben über die Wochenleiste (Mo–Fr dieser und nächster Woche) oder über die Datumsauswahl. Standard ist heute (Europe/Berlin). Das Datum steht zusätzlich in der URL (`#2026-12-08`).
- Bewerten: Karte ziehen (Finger/Maus), die Buttons ✗ / ♥ oder die Tasten ← / →. Mit ↶ (bzw. `z`/Backspace) machst du beim Swipen die letzte Bewertung rückgängig. In der Übersicht am Ende gibt es nur „Nochmal swipen“.
- Die Bewertungen liegen pro Tag in `localStorage` (`swipe:YYYY-MM-DD`). **Reset** löscht nach einer Rückfrage die Bewertungen des gewählten Tages. Die Rückfrage ist ein eigener Dialog statt `confirm()`, weil eingebettete Seiten `confirm()` blockieren.
- **Standort:** Die Kachel „📍 FFM“ links neben den Wochentagen wechselt zwischen Frankfurt (FFM), Düsseldorf (DUS) und Hannover (HAN). Sie steht bei den Tagen, weil Ort und Tag zusammen bestimmen, was angezeigt wird. Die Filterleiste darunter enthält nur Filter (Alle, Ernährung, Kategorien). Beim ersten Besuch ohne gespeicherte Wahl fragt der Browser nach dem Standort, und es startet die nächstgelegene Kantine (höchstens 100 km entfernt). Die Koordinaten bleiben im Gerät. Bei Ablehnung, Fehler oder Zeitüberschreitung (8 s) bleibt es bei **Frankfurt**. Die manuelle Wahl über den Knopf wird gespeichert (`localStorage["swipe-location"]`) und hat danach immer Vorrang, die Erkennung läuft dann nicht mehr. Die automatische Erkennung selbst wird nicht gespeichert. Bewertungen sind pro Gericht gespeichert und bleiben beim Wechsel erhalten.
- **Ernährung:** Der Knopf „🍽️ Ernährung“ in der Filterleiste öffnet ein Menü mit Alles, Pescetarisch (vegetarisch oder Fisch), Vegetarisch und Vegan. Die Zahlen zeigen, wie viele Gerichte in den aktiven Kategorien übrig bleiben. Die Wahl wird gespeichert (`swipe-diet`) und wirkt auf Stapel, Kategorie-Zähler und Übersicht, nicht auf „Alle“.
- **Alle Gerichte auf einen Blick:** Der Knopf „▦ Alle“ vorne in der Filterleiste öffnet eine Vollbild-Übersicht mit allen Gerichten des Tages als Kacheln, unabhängig vom Filter. Sie ist nach Kategorien gruppiert und nach Kalorien sortiert. Bereits bewertete Gerichte tragen ♥ oder ✕, abgelehnte sind ausgegraut. Schließen mit ✕ oder Esc.
- **Sortierung nach Kalorien:** Der Stapel beginnt mit dem kalorienärmsten Gericht und wird nach oben hin gehaltvoller. Gerichte ohne Schätzung (Salatbar) kommen ans Ende. In der Übersicht ist jede Bistro-Gruppe ebenfalls aufsteigend sortiert, und die Gruppe mit dem kalorienärmsten Favoriten steht oben.
- **Kurzanleitung:** Beim ersten Besuch erscheint einmal ein kleiner Dialog („So geht's“: rechts wischen = gut, links = eher nicht). Der Schlüssel `localStorage["swipe-intro"]` wird schon beim Anzeigen gesetzt, damit er nie ein zweites Mal kommt. Ohne nutzbaren Speicher erscheint er gar nicht. „Los geht's“ löst kurz eine Explosion aus Essens-Emojis aus dem Knopf aus (reine Dekoration, bei „Bewegung reduzieren“ nur Ein- und Ausblenden). Schließen per Knopf, Tipp daneben oder Esc (ohne Explosion); solange er offen ist, wischen die Pfeiltasten nicht im Hintergrund.
- **Design (System/Hell/Dunkel):** Der Knopf 🖥️/☀️/🌙 neben dem Datum wechselt reihum zwischen System, Hell und Dunkel. Standard ist System: die Seite folgt der Einstellung des Geräts, auch wenn sich diese später ändert. Hell und Dunkel gelten fest (`localStorage["swipe-theme"]`: `light` oder `dark`; bei System ist der Schlüssel nicht gesetzt, ein alter Wert `system` wird wie „nicht gesetzt“ behandelt). `theme-init.js` setzt das Design schon vor dem ersten Zeichnen, damit nichts aufblitzt.
- **Farbthema:** Der Knopf 🎨 öffnet ein Menü mit vier Farbthemen: Klassisch (bisheriges Blau/Grün), Nordic Earth & Sage, Warm Editorial und Architectural Ink. Das Farbthema ist unabhängig von Hell/Dunkel, jedes Thema gibt es in beiden Varianten (die dunklen Varianten sind aus den Palettenfarben abgeleitet). Gespeichert in `localStorage["swipe-palette"]` (`nordic`, `editorial`, `ink`; Klassisch = nicht gesetzt). Umgesetzt über `data-palette` am `<html>` in `styles.css`; die Vorschaupunkte im Menü nutzen dieselben CSS-Blöcke (Akzent, Karte, Hintergrund) und zeigen so immer die echten Farben im aktuellen Hell/Dunkel; `test/contrast.test.js` prüft alle Themen in Hell und Dunkel auf Kontrast.
- **Auf den Homescreen:** In Safari *Teilen → Zum Home-Bildschirm*. Die App bekommt ein eigenes Icon (`public/icons/`, Quelle `icons/icon.svg`) und öffnet sich ohne Browser-Leisten. Achtung: Die Homescreen-App hat auf dem iPhone einen eigenen Speicher, Bewertungen aus Safari sind dort nicht zu sehen.
- Jede Karte zeigt eine **Kalorienschätzung** (orange, „≈ 650 kcal“), siehe unten, daneben eine **Proteinschätzung** (blau, „≈ 45 g Protein“) und eine **Fettschätzung** (lila, „≈ 30 g Fett“). Lässt sich nichts schätzen, steht dort grau „Nährwerte unbekannt“.
- **Allergene und Zusatzstoffe ausgeschrieben:** Ein Tipp irgendwo auf den Fläche unter dem Bild einer Karte (oder auf den Text einer Kachel in der Übersicht) öffnet die Detailansicht. Dort stehen die Kürzel (Ls, D, G …) mit ihrem vollen Namen aus der API.
- In der Übersicht entfernt ✕ ein Gericht nachträglich aus den Favoriten (es zählt dann als Nope).
- **Easter Egg „Fettsack-Modus“:** `fettsack` tippen (Tastatur) oder 5× schnell auf das Datum oben tippen. Dann zeigt der Stapel nur noch die bis zu fünf kalorienreichsten Hauptgerichte und Snacks des Tages ab geschätzt 650 kcal (unabhängig vom Kategorie- und Ernährungsfilter; Salat, Suppe, Beilage, Dessert und Getränke nie). Gibt es nichts so Schweres, bleibt der Stapel leer („Heute gibt es nichts Fettiges.“). Jedes Nope (Button, ←, Wischen nach links) zählt als Like. Beim Aktivieren regnet es kurz Fast Food (bei „Bewegung reduzieren“ im System blenden die Teile nur ein und aus, ohne zu fallen). Dieselbe Eingabe oder ein Tipp auf den Banner beendet den Modus. Die Bewertungen daraus bleiben im Speicher der Seite und landen nicht in `localStorage`, echte Bewertungen werden nicht verändert.
- **Easter Egg „Tablett-Rush“:** Knopf 🎮 oben neben dem Farbthema, `mahlzeit` tippen (Tastatur) oder 5× schnell auf den Fortschrittszähler („3 / 12“) unter den Knöpfen, auf „Deine Favoriten“ oder auf das Teller-Symbol der Leer-Ansicht tippen (Handy). Ein Hochkant-Minispiel (auf breiten Bildschirmen eine schmale Spalte, am Handy im Querformat pausiert es mit dem Hinweis „Bitte Handy drehen“). Nach einem Countdown fällt Essen, das man mit dem Teller fängt (Finger ziehen, Maus oder ←/→, `A`/`D`). Jedes Essen gibt einen Punkt, Kuchen und Donut drei. Treffer in Folge bauen eine Combo auf (×2 ab 5, ×3 ab 10, ×4 ab 15), Angebranntes oder Verdorbenes (🔥, 🦠, 🪰, 🪳) zu fangen oder Essen fallen zu lassen setzt sie zurück und kostet eines von drei Leben. das Essen bestimmt das Tempo: ☕ gibt sechs Sekunden Koffein-Kick (Spiel ×1,3 schneller, dafür +1 Punkt je Treffer), Deftiges (🍔 🍕 🍟 🌮 🍝) bremst drei Sekunden („schwer im Magen“, ×0,8), Leichtes wie Salat und Obst ändert nichts, ❤️ (nur wenn ein Leben fehlt) gibt eines zurück. Alle 8 Punkte steigt die Stufe (Frühstück → Mittagsansturm → … → Michelin-Wahnsinn): schneller, mehr Angebranntes, andere Farbtönung. Der Hintergrund ist ein laufendes Tischdecken-Karo mit treibenden Essens-Silhouetten, die Farben kommen aus dem gewählten Farbthema (Hell/Dunkel). Bei „Bewegung reduzieren“ im System steht der Hintergrund still, ohne Wackeln und Funken (das fallende Essen bleibt, es ist das Spiel). Nach dem Spiel gibt es einen Rang („Küchen-Neuling“ bis „Mittagslegende“), Statistik und die fünf besten Ergebnisse. `localStorage`: `swipe-game-best` (Rekord) und `swipe-game-top` (Bestenliste). Esc oder ⏸ (auch `P`, bei Tab-Wechsel automatisch) pausiert, danach schließt Esc oder ✕. Tasten wirken nicht auf die Seite dahinter. Der Code (`game.js`) wird erst beim Start geladen. Die UI-Tests (`test/ui.test.js`) spielen das Ganze auf Handy und Desktop, hell, dunkel und mit reduzierter Bewegung durch; mit `GAME_SHOTS=<Ordner> npm test` legen sie Screenshots ab.
- **Neigungs-Effekt (nur Handy):** Kippt man das Handy, verschiebt sich das Bild der Karte um bis zu 10 px gegen die Neigung (Parallax, Lagesensor `deviceorientation`; das Bild ist dafür um 12 % vergrößert). Die Ausgangslage folgt der Haltung langsam, ein dauerhaft schräg gehaltenes Handy bleibt also mittig. Nur bei Touch-Geräten und ohne reduzierte Bewegung. iOS fragt nach der ersten Berührung einmal um Erlaubnis (Pflicht von Apple), Android nicht. Ohne Erlaubnis oder Sensor bleibt alles beim Alten.
- **Hinweis bei Untätigkeit:** Passiert auf der Swipe-Ansicht 7 Sekunden lang nichts, poppt zufällig Like oder Nope auf (Knopf wippt mit Ring, die Karte rückt 13 px in die Richtung, der Stempel LIKE/NOPE erscheint). Danach wechseln beide Seiten ab, höchstens dreimal je Pause. Jede Eingabe (Tippen, Maus, Tasten, Scrollen) bricht den Hinweis ab und startet die Wartezeit neu. Er erscheint nie über Dialogen, Menüs, Detail- oder Bildansicht, im Spiel oder im Fettsack-Modus; bei reduzierter Bewegung gibt es nur Stempel und Ring.

## Endpunkte

| Endpunkt | Beschreibung |
|---|---|
| `GET /api/menu?date=YYYY-MM-DD&location=ffm` | Alle Gerichte des Tages aus allen Bistros des Standorts (`ffm` = Frankfurt, Standard; `dus` = Düsseldorf, `han` = Hannover), mit internem/externem Preis, Labels und Allergenen. Ein ausgefallenes Bistro landet in `errors[]`, die anderen kommen trotzdem. Ungültiges Datum (auch mehr als 31 Tage zurück oder 62 Tage voraus) oder unbekannter Standort: 400. Alle Bistros des Standorts ausgefallen: 502. Cache: 10 min pro Standort und Tag. |
| `GET /api/image/:restaurantId/:detailId` | Gerichtsbild (PNG/JPEG, aus Base64 dekodiert) mit `Cache-Control: public, max-age=86400`. restaurantId ist auf die Bistros der bekannten Standorte beschränkt (Whitelist), sonst 400. Nur für Gerichte, die der Server im Menü geliefert hat, sonst 404 (kein Abfragen beliebiger IDs). Kein Bild: 404. Server-Cache: 24 h. |
| alles andere | statische Dateien aus `public/` |

Alle Antworten tragen Sicherheits-Header (`nosniff`, `Referrer-Policy`, `Content-Security-Policy`) aus `headers.js`. Der statische Build schreibt sie als `dist/_headers` für Cloudflare Pages. Der Server-Cache ist auf 500 Einträge begrenzt.

### Neuen Standort ergänzen

1. Restaurant-ID: `GET <API-Basis>/Restaurant/v1/restaurants` (Basis-Adresse wie in `server.js`) listet alle Restaurants (`restaurant_ID`, Name).
2. Screen-ID: `GET /DigitalSignage/v1/screen/<n>/article?restaurantId=<id>&date=YYYY-MM-DD` für `n` durchprobieren. Der Screen mit allen Tagesgerichten ist der richtige. Es gibt keine Listen-Route dafür. Der Screen hängt nicht an `restaurantId`: dieselbe Screen-ID liefert für jede ID dieselben Artikel, das Restaurant steht im `restaurant_ID` jedes Artikels.
3. Eintrag in `locations.js`, Name in `LOCATIONS` in `public/app.js` und Ort in `NEARBY_ORTE` in `public/nearby.js`. Steht in `name` nur ein Slot-Name statt des Gerichts, `dishFromDescription: true` setzen und fehlende Slot-Stichwörter in `CATEGORY_RULES` ergänzen.

### Aufbereitung der Upstream-Daten

- Verworfen werden: Einträge ohne `articleDetail` (leere Slots), Einträge mit `isPageBreak` und Einträge mit `isRefund` (Recup-Pfand).
- Angezeigt wird `articleDetail.name` (getrimmt). Wiederholt die Beschreibung den Namen, wird dieser Teil abgeschnitten. **Düsseldorf und Hannover** sind anders: Dort ist `name` nur der Kassen-Slot („Kochstudio Mittwoch KW50“), das eigentliche Gericht steht in `guestDescription`. Für Restaurants mit `dishFromDescription` (siehe `locations.js`) wird deshalb diese Beschreibung zum Namen. Dieselbe Suppe in zwei Größen („Suppe klein“/„Suppe Groß“) bekommt die Größe als Zusatz, z. B. „Tomatencreme Suppe (klein)“.
- Preise kommen pro Bistro und Tag aus `POST /Articles/v1/price` (Preisstufe intern/extern) und werden auf Cent gerundet. Die Preisstufe für extern ist je Standort verschieden: Frankfurt nutzt „Intern zuzüglich 100% Aufschlag Absolut“, in Düsseldorf liefert genau diese Stufe nur den internen Preis, dort gilt „Intern zuzüglich 67% Aufschlag absolut“ (`priceExternLevel` in `locations.js`). Die Stufen-IDs stehen unter `GET /Configuration/v1/priceLevels?restaurantId=…`.
- **Ruhetage:** Dauerartikel wie Salatbar, Obstsalat oder monatsweise eingetragene Pommes frites (Gültigkeit > 14 Tage; Tagesgerichte gelten höchstens etwa 7 Tage) liefert die API an *jedem* Tag, auch an Wochenenden und Feiertagen. Hat ein Bistro an einem Tag ausschließlich solche Dauerartikel, gilt es als geschlossen und liefert keine Gerichte.

### Kategorien & Filter

Jedes Gericht bekommt ein Feld `category`: Hauptgericht, Suppe, Salat, Beilage, Dessert, Snack oder Getränk. Die API hat dafür kein eigenes Feld. Die Kategorie wird deshalb aus dem Kassen-Slot abgeleitet, an dem das Gericht hängt (`article.name`, z. B. „Pasta 1 BR / F“ → Hauptgericht, „Beilage 2 0,85 €“ → Beilage, „Tagessuppe“ → Suppe; in Düsseldorf „Kochstudio“, „Manufaktur“ und „Klassiker“ → Hauptgericht; in Hannover „Veggie / H“, „Global / H“ und „Aktion / H“ → Hauptgericht, „Kohlenhydrate / H“ und „Gemüse / H“ → Beilage, „Salat Waage / H“ → Salat), siehe `CATEGORY_RULES` in `server.js`. Passt keine Regel, entscheidet die Artikelliste der Kasse (64 = warme Speise → Hauptgericht, 68 → Beilage).

In der App wählt der Knopf „Kategorien“ in der Filterleiste per Dropdown mit Mehrfachauswahl die Kategorien (das Menü bleibt beim Antippen offen, mindestens eine bleibt aktiv). **Standard ist „nur Hauptgerichte“.** Die Auswahl wird gespeichert (`localStorage["swipe-filter"]`). Stapel, Fortschritt und Übersicht beziehen sich auf die gewählten Kategorien. Bewertungen ausgeblendeter Kategorien bleiben erhalten.

### Vorschläge aus der Umgebung

Hat man am Ende nichts geliked, zeigt die Übersicht unter „Stattdessen in der Nähe“ eine Auswahl an Lokalen und Küchen rund um den Platz der Republik (nur Frankfurt; für Düsseldorf und Hannover gibt es nur die Kategorien mit einer Kartensuche in „Düsseldorf“ bzw. „Hannover“, solange dort keine genauere Adresse und keine Läden gepflegt sind) (Asiatisch, Döner, Pizza, Sushi, Burger, Salat, Bäcker). Konkrete Läden hängen in ihrer Kategorie, z. B. Aunty Zhong's und Mia Nudelhaus unter „Asiatisch“. Jede Kategorie lässt sich aufklappen und enthält Läden, die jeweils direkt auf Google Maps verlinken (Suche nach Name und Adresse), es gibt bewusst keine Entfernungen, Gehzeiten oder Öffnungszeiten, die veralten würden. Die Liste steht in `public/nearby.js`, es wird nichts abgefragt oder gespeichert.

### Ernährungsform

Die Kantine markiert nur „Vegan“ und „Vegetarisch“, und auch das lückenhaft. `diet.js` ordnet jedes Gericht als `vegan`, `vegetarisch`, `fisch` oder `fleisch` ein:

1. Label der Kantine (Vegan / Vegetarisch) hat Vorrang.
2. „vegan“, „veggie“, „vegetarisch“ im Namen (damit z. B. eine vegane Currywurst nicht als Fleisch gilt).
3. Fleisch-Stichwort in Name oder Beschreibung (Rind, Schwein, Hähnchen, Pute, Salami, Schinken, Hack, Bolognese, Schnitzel, Gulasch, Rouladen …) → Fleisch.
4. Fisch-Stichwort (Lachs, Zander, Garnelen …) oder Allergen Fisch, Krebstiere, Weichtiere → Fisch.
5. Sonst „vermutlich vegetarisch“ (`dietGuess: true`). Auf der Karte steht dann ein grauer Hinweis, weil z. B. Gelatine im Dessert nicht erkennbar ist.

Falsch eingeordnete Gerichte behebst du mit einem zusätzlichen Stichwort in `MEAT` oder `FISH`.

### Kalorien (Schätzung)

Die API liefert keine Nährwerte (`nutrientValues` ist immer leer). `kcal.js` schätzt die Kalorien deshalb per Baukasten: Name und Beschreibung werden gegen eine lange Begriffsliste (`TERMS`) geprüft, und jeder Bestandteil zählt mit seiner Rolle:

- **Gericht** mit Sättigungsbeilage (Pizza ≈ 850, Lasagne ≈ 650, Bowl ≈ 600, Curry ≈ 600, Eintopf ≈ 450),
- **Hauptkomponente** ohne Beilage (Schnitzel ≈ 550, Fleischkäse ≈ 500, Bratwurst ≈ 400, Bolognese-Soße ≈ 380, Gulasch ≈ 350, Hähnchenbrust ≈ 250, Falafel ≈ 450, Tofu ≈ 250),
- **Sättigungsbeilage** (Pommes ≈ 400, Pasta ≈ 250, Reis ≈ 220, Püree ≈ 200, Kartoffeln ≈ 150),
- **Gemüse/Salat** als Beilage,
- **Extras** wie Käse (Parmesan als Streukäse kleiner), Rahm, Butter, paniert, Speck, Spiegelei, Mayo, Pesto, Kokos, Nüsse, Soße (je Gruppe zählt der höchste Treffer),
- **Süßes**, **Suppe** und **Getränk** mit eigenen Portionsgrößen.

Ein Hauptgericht ist dann Gericht + 40 % der Hauptkomponente (Salami auf der Pizza) oder Hauptkomponente + Beilage oder doppelte Beilage (Pasta, Rösti als Hauptgericht), dazu die Extras (beim fertigen Gericht nur halb, Käse auf Pizza und Auflauf gar nicht) und 50 kcal für Gemüse. Es liegt zwischen 400 und 1400 kcal. Beispiel: „Fleischkäse | Bratkartoffeln | Spiegelei“ = 500 + 250 + 120 (Spiegelei als Extra) → ≈ 850 (von mehreren Hauptkomponenten zählt nur die schwerste). Suppe, Dessert, Beilage, Getränk und Salat werden nach der Kategorie aus `server.js` kleiner gerechnet; „(Groß)“ bei Suppen zählt × 1,6. Die Werte werden auf 50 gerundet. Passt kein einziger Begriff, gibt es keinen Wert (`null`), ebenso für die Salatbar und Salat nach Gewicht; die Karte zeigt dann „Nährwerte unbekannt“, und das Gericht steht beim Sortieren nach Kalorien am Ende. Eine Schätzung nach Preis gibt es bewusst nicht mehr. Wird nur ein Teil erkannt, zählen unbekannte Bestandteile nicht mit; der Wert kann dann zu niedrig sein. **Das sind grobe Richtwerte (±30 %), keine Herstellerangaben.** Falsch geschätzte Gerichte behebst du mit einem Begriff in `TERMS` oder einem angepassten Wert; die Reihenfolge der Liste spielt keine Rolle.

Kalibriert wurde unter anderem anhand der KI-Gegenprobe (siehe „KI-Nährwerte“): Gemüse als Beilage zählt mit 130 kcal (Fett vom Anbraten), Milchreis 300, Spanferkelbraten ≈ 450 für den Braten und Pho/Phở ≈ 400 (leichter als Ramen). Steht „klein“ im Namen eines Hauptgerichts („Erbseneintopf klein“), zählen 60 % und die Untergrenze von 400 kcal entfällt.

Die Portionswerte sind an üblichen Nährwerttabellen (z. B. fddb, Yazio, FatSecret) für Standardgerichte ausgerichtet, z. B. Currywurst mit Pommes, Spaghetti Bolognese, Leberkäse mit Spiegelei, Rinderbrühe, Tomatencremesuppe, Milchreis. Kantinenportionen sind oft größer als die Portionen dort.

Das Feld im Menü-JSON heißt `kcal: number | null`.

### Protein (Schätzung)

Die Proteinschätzung nutzt dieselbe Begriffsliste und dieselbe Rechnung wie die Kalorien (`estimateProtein` in `kcal.js`): Jeder Begriff in `TERMS` hat neben den kcal auch Gramm Protein für dieselbe Portion, z. B. Hähnchen ≈ 35 g, Schnitzel ≈ 40 g, Fisch ≈ 32 g, Tofu ≈ 18 g, Falafel ≈ 20 g, Pasta ≈ 9 g, Pommes ≈ 5 g, Käse als Extra ≈ 10 g, Quark ≈ 14 g. Beispiel: „Fleischkäse | Bratkartoffeln | Spiegelei“ = 20 + 4 + 7 → ≈ 30 g. Ein Hauptgericht liegt zwischen 10 und 80 g. Werte ab 10 g sind auf 5 gerundet, darunter auf 1. Ohne passenden Begriff gibt es wie bei den Kalorien keinen Wert. **Grobe Richtwerte (±30 %), keine Herstellerangaben.** Falsche Werte behebst du in `TERMS`, wie bei den Kalorien. Die Karte zeigt einen blauen Chip „≈ 45 g Protein“.

Das Feld im Menü-JSON heißt `protein: number | null`.

### Fett (Schätzung)

Auch Fett läuft über dieselbe Begriffsliste und Rechnung (`estimateFat` in `kcal.js`, dritte Wertespalte in `TERMS`), z. B. Schnitzel ≈ 30 g, Bratwurst ≈ 32 g, Hähnchen ≈ 6 g, Fisch ≈ 6 g, Lachs ≈ 22 g, Fleischkäse ≈ 42 g, Pommes ≈ 20 g, Reis und Kartoffeln ≈ 1 g, Käse ≈ 12 g, Rahm ≈ 12 g, Butter ≈ 13 g, Mayo ≈ 13 g als Extras. Beispiel: „Fish & Chips | Remoulade“ ≈ 50 g. Ein Hauptgericht liegt zwischen 5 und 90 g, gerundet wie beim Protein. Ein Test sorgt dafür, dass das Fett nie mehr Energie liefert als die geschätzten kcal (9 kcal pro Gramm). **Grobe Richtwerte (±30 %), keine Herstellerangaben.** Die Karte zeigt einen lila Chip „≈ 30 g Fett“.

Das Feld im Menü-JSON heißt `fat: number | null`.

### KI-Nährwerte (optional, OpenRouter)

Findet der Baukasten nichts („Nährwerte unbekannt“), kann `llm-nutrition.js` kcal, Protein und Fett von einem KI-Modell schätzen lassen. Das läuft nur im Build der statischen Seite (`build-static.js`), nie pro Besucher, und nutzt ein Free-Modell von [OpenRouter](https://openrouter.ai/collections/free-models) (Modell-ID mit `:free`). Salatbar und Gerichte nach Gewicht bleiben ohne Wert.

- Alle neuen Gerichte eines Laufs gehen gebündelt in eine Anfrage (höchstens 40 je Anfrage, 2 Anfragen je Lauf).
- Ergebnisse stehen in `.cache/nutrition.json` (Schlüssel = Hash aus Name und Beschreibung; im Workflow per `actions/cache`). Ein Gericht wird so nur einmal gefragt. Eine unbrauchbare Antwort wird erst nach 24 h wiederholt.
- Fehler (Limit, Netz, kaputte Antwort) werden nicht gecacht und stoppen den Build nicht: das Gericht bleibt dann bei „Nährwerte unbekannt“.
- Zahlen werden geprüft (kcal 30–2000, Protein und Fett ≤ 150 g, Fett nicht mehr Energie als die kcal) und gerundet; sonst gelten sie als Fehlantwort.
- Das Gericht bekommt `nutritionSource: "ki"`; die Chips zeigen dann im Tooltip „Schätzung eines KI-Modells“. Es bleibt eine grobe Schätzung ohne Gewähr.

Einrichten: bei OpenRouter einen API-Key erzeugen, in GitHub unter Settings → Secrets and variables → Actions als Secret `OPENROUTER_API_KEY` und als Variable `OPENROUTER_MODEL` (z. B. ein Modell mit Endung `:free`; die Liste ändert sich, deshalb nicht fest im Code; mehrere kommagetrennt als Fallback, wenn das erste gedrosselt ist, z. B. `google/gemma-4-31b-it:free,z-ai/glm-5.3:free`) eintragen. Fehlt eines von beiden, läuft alles wie bisher. Lokal: `OPENROUTER_API_KEY=… OPENROUTER_MODEL=… node build-static.js` (Cache-Ort per `NUTRITION_CACHE`). Der Dev-Server (`npm start`) nutzt die KI nicht.

**Gegenprobe (nur Log):** Zusätzlich lässt der Build die KI auch die Gerichte schätzen, die der Baukasten schon kennt (höchstens 4 Anfragen je Lauf, danach Cache, Präfix `v:`). Diese Werte werden nie angezeigt oder in die Menüs geschrieben. Im Build-Log stehen die mediane Abweichung und die 30 größten kcal-Ausreißer (Baukasten gegenüber KI). Damit lässt sich `TERMS` in `kcal.js` gezielt verbessern. Ausschalten mit `KI_VERGLEICH=0`; sie wird übersprungen, wenn die KI-Anfrage davor fehlgeschlagen ist.

**KI vertrauen bei starker Abweichung:** Weicht die KI-Schätzung der Gegenprobe bei den kcal um mehr als `KI_SCHWELLE` Prozent (Standard 10, auch nach unten) vom Baukasten ab, gelten kcal, Protein und Fett der KI, und das Gericht trägt `nutritionSource: "ki"` samt „KI“-Chip. Darunter (bis 10 %) bleibt der Baukasten. Die Schwelle ändern: Repository-Variable `KI_SCHWELLE` (z. B. `20` für enger, `aus` zum Abschalten), lokal `KI_SCHWELLE=…`. Damit „Suppe“ und „Hauptgericht“ nicht verwechselt werden, steht die Kategorie im Prompt und im Cache-Schlüssel. Tippt man auf die Chips, erklärt die Detailansicht unter „Nährwerte“ das KI-Zeichen („KI-generierte Schätzung, keine Angabe der Kantine“), wie bei den Allergenen. Der Build-Log listet jedes ersetzte Gericht mit Baukasten- und KI-Wert (kcal/Protein/Fett).

Das Feld im Menü-JSON: `nutritionSource: "ki"` (nur bei ergänzten Gerichten, sonst fehlt es).

## Dateien

```
server.js          Server + Proxy + Cache (node:http, fetch)
headers.js         Sicherheits-Header (Server und `dist/_headers`)
locations.js       Standorte und ihre Restaurants (IDs, Screens), von Server und Build genutzt
kcal.js            Schätzung von Kalorien, Protein und Fett (Baukasten aus Begriffsliste)
llm-nutrition.js   Optional: KI-Nährwerte (OpenRouter) für Gerichte ohne Baukasten-Wert, nur im Build
diet.js            Einordnung vegan / vegetarisch / Fisch / Fleisch
test/              Tests (`npm test`, node:test; UI-Tests mit Playwright, API gemockt)
build-static.js    Erzeugt die statische Snapshot-Version in dist/
.github/workflows/update.yml  Build + Veröffentlichung auf Cloudflare Pages (manuell/Worker, Push)
scheduler/         Cloudflare Worker, der den Workflow per Cron zuverlässig anstößt (worker.js, wrangler.toml)
public/index.html  Markup
public/app.js      Swipe-Logik, State, Rendering (Vanilla JS)
public/game.js     Easter Egg „Tablett-Rush“ (Minispiel, wird erst beim Start nachgeladen)
public/pull-refresh.js  Herunterziehen zum Neuladen (Pull-to-Refresh, nur Touch, nicht auf Karten und in Dialogen)
public/nearby.js   Vorschläge aus der Umgebung (Platz der Republik, je Standort), erscheinen wenn nichts geliked wurde
public/styles.css  Styles (mobile first, Hell/Dunkel)
public/theme-init.js  setzt Hell/Dunkel und Farbthema vor dem ersten Zeichnen
public/favicon.svg, public/icons/, public/manifest.webmanifest  App-Icon und Web-App-Manifest
SECURITY.md        Meldeweg für Sicherheitslücken und Schutzmaßnahmen
.github/dependabot.yml  Wöchentliche Updates der GitHub Actions
.github/CODEOWNERS     Besitzer für Workflow- und Sicherheitsdateien
screenshots/       Screenshots aus der Abnahme
```
