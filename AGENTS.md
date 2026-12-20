# Agent-Anweisungen

Kantinen-Swipe: Vanilla JS, Node ≥ 20, **keine Dependencies**. Sprache von UI, Kommentaren und Commit-Texten ist Deutsch. README, `docs/` und `SECURITY.md` sind auf Englisch (Dokumentation bitte auf Englisch pflegen).

## Git

- Commits kurz und deutsch, ein logischer Schritt pro Commit (siehe `git log`).
- Gepushte, gemeinsam genutzte Commits nicht umschreiben, außer auf Anfrage.
- **Ein Push auf `main` startet den Deploy-Workflow** und veröffentlicht die Seite auf Cloudflare Pages. Nur pushen, wenn gewünscht.
- Pull Requests werden nicht übernommen (öffentliches Repo, nur der Besitzer ändert). Wünsche und Fehler als Issue.

## Bauen und testen

- Es gibt keinen Linter und keine Build-Abhängigkeiten, `npm install` entfällt. Tests nutzen den eingebauten Runner von Node (`node:test`).
- **Vor jedem Push `npm test` ausführen. Nur pushen, wenn alles grün ist.** Schlägt ein Test fehl, den Fehler beheben (nicht den Test löschen oder abschwächen) und erneut laufen lassen.
- Neue oder geänderte Funktionen bekommen Tests in `test/` (`*.test.js`): Logik (`kcal.js`, `diet.js`, Server-Validierung) als Unit-/HTTP-Test, UI-Verhalten in `test/ui.test.js` (Playwright mit gemockter API, ohne Netz). Ohne Playwright werden die UI-Tests übersprungen: das in der Abschlussnachricht sagen.
- Start: `npm start` (Port per `PORT=…`, Standard 3000). Prüfe Änderungen im laufenden Server und im Browser (Playwright ist vorinstalliert), nicht nur per Lesen.
- Hinter einem Proxy: `NODE_USE_ENV_PROXY=1 npm start`. Der Server muss die Upstream-API erreichen (Adresse siehe `UPSTREAM_URL` bzw. Standard in `server.js`).
- Statische Version prüfen: Server starten, dann `node build-static.js` → `dist/` (nicht committen). Ohne Netz zur API lässt sich das nicht prüfen: sag das, behaupte nie, es hätte geklappt.
- Port 3000 kann belegt sein, wenn andere Agents laufen: freien Port wählen (`lsof -iTCP:<port> -sTCP:LISTEN`) und am Ende nur den eigenen Server beenden.

## Regeln, auf die der Code baut

- Die API ist inoffiziell und undokumentiert . Nie pro Besucher abfragen: öffentlich läuft nur die statische Version nach Zeitplan. Cache-Zeiten in `server.js` nicht verkürzen.
- `/api/image/:restaurantId/:detailId` lässt nur die Bistros aus `RESTAURANTS` zu (Whitelist aus `locations.js`). Datum und IDs an Vertrauensgrenzen immer validieren.
- Ein ausgefallenes Bistro landet in `errors[]`, die anderen kommen trotzdem. Fehler nicht cachen.
- Die statische Version liest `data/menu-<standort>-YYYY-MM-DD.json` statt `/api/menu` (`data-mode="static"`). Jede Änderung am Menü-JSON oder an Bildpfaden muss in `server.js` **und** `build-static.js` passen.
- Kategorien (`CATEGORY_RULES` in `server.js`), Ernährung (`MEAT`/`FISH` in `diet.js`) und Nährwerte (`TERMS` in `kcal.js`, Baukasten: Rolle, kcal, Protein und Fett je Begriff) sind Faustregeln. Fehlerhafte Einordnung durch ein Stichwort beheben, nicht durch Sonderfälle im Code. Kalorienwerte bleiben als Schätzung (±30 %) gekennzeichnet.
- Nach Änderungen an Kategorien, Diät oder Kalorien die Doku dazu (`docs/nutrition.md`) mitziehen.
- Bewertungen liegen im `localStorage` (`swipe:YYYY-MM-DD` mit `decisions` und `votes`, `swipe-filter`, `swipe-diet`, `swipe-theme`, `swipe-palette`, `swipe-location`, `swipe-intro`, `swipe-game-best`, `swipe-game-top`, `swipe-stats` (Einwilligung: `ja`/`aus`), `swipe-supa` (Statistik eingerichtet, nur für die Anzeige von 📊)); im `sessionStorage` nur `swipe-stats-cache:<Standort>` (letzte Statistik, für sofortiges Anzeigen). Schlüssel nicht umbenennen, sonst gehen Nutzerdaten verloren.
- Anonyme Statistik (`public/supa.js`, `supabase/schema.sql`, `docs/statistics.md`): keine Namen, keine Geräte-ID, kein Fingerprint, keine IP in die Daten. Gesendet wird erst nach Einwilligung. Die Rolle `anon` bekommt nie direkten Tabellenzugriff, nur geprüfte Funktionen, lesend nur Summen. Neue Felder in `submit_*` und im Client gleichzeitig ändern; `schema.sql` muss erneut ausführbar bleiben. Ohne `config.json` muss die App unverändert laufen.
- Keine `confirm()`/`alert()`: eingebettete Seiten blockieren sie, es gibt einen eigenen Dialog.
- Die Seite ist inoffiziell gekennzeichnet und für Suchmaschinen gesperrt (`PUBLIC=1`: `noindex`, `robots.txt`). Das nicht aufweichen.

## Frontend

- Mobile first: jede Änderung an `public/` muss auf dem Handy funktionieren; Desktop darf sich nur auf Wunsch ändern.
- Prüfe geänderte Ansichten bei 390×844 und 360×740 mit Touch-Emulation sowie Querformat: kein seitliches Scrollen, Tap-Ziele ≥ 40×40 px, Eingabefelder ≥ 16 px Schrift, keine Überlappung.
- Hell und Dunkel prüfen. `theme-init.js` muss vor dem ersten Zeichnen laufen, nichts darin nachladen.
- Kontrast: Text mindestens 4,5:1, Icons mindestens 3:1, in Hell und Dunkel. Füllung mit weißem Text (`--accent`, `--like`, `--nope-fill`) und Text auf Fläche (`--accent-text`, `--like-text`) sind getrennte Variablen. `test/contrast.test.js` prüft das direkt in `styles.css`. Neue Farben dort eintragen, nicht ungeprüft einsetzen.
- Keine Angaben, die veralten oder sich nicht belegen lassen (Öffnungszeiten, Gehzeiten, Entfernungen). Menüs und Auswahllisten brauchen einen sichtbaren Tastaturfokus (kein `outline: none` ohne Ersatz).
- Bedienung per Touch, Maus und Tastatur (←/→, `z`/Backspace, Esc) muss erhalten bleiben.
- Neue Screenshots nach `screenshots/` nur, wenn sich die Ansicht sichtbar ändert.

## Workflow `.github/workflows/update.yml`

- Fremde Actions bleiben auf Commit-SHAs festgenagelt, `wrangler` auf fester Version. Der Token darf nur im Upload-Schritt stehen.
- Nie auf Pull Requests oder Issues von Fremden reagieren lassen.
- Der Workflow hat keinen `schedule:`. Den Zeitplan (Mo–Fr 9–12 Uhr Berliner Zeit, alle 15 Minuten) liefert der Cloudflare Worker in `scheduler/` per `workflow_dispatch`. `workflow_dispatch` im Workflow nicht entfernen. Änderungen an `scheduler/` wirken erst nach `wrangler deploy` durch den Besitzer. Aktionskontingente beachten (500 Cloudflare-Deployments/Monat).
- **Keinen `schedule:`/`cron:` in `update.yml` wieder einführen.** GitHub startet geplante Läufe im Namen dessen, der sie zuletzt geändert hat. Ein Agent-Commit (Autor `claude`) legte den Zeitplan still (Dezember 2026), und GitHub-Cron ist ohnehin unzuverlässig. Dafür gibt es den Worker.

## Dokumentation

- Neue Endpunkte, Dateien oder Umgebungsvariablen stehen in `docs/` („api.md“, „files.md“, „hosting.md“ für Variablen).
- Keine Secrets oder Konto-Tokens committen.

## Skills

Wiederkehrende Abläufe liegen als Skills in `.claude/skills/<name>/SKILL.md`: `naehrwerte-kategorien-aendern`, `frontend-aendern`, `statistik-aendern`, `statische-version-pruefen`, `release-pruefen`. Die Regeln in dieser Datei gelten weiter; die Skills beschreiben nur den Ablauf dazu.

## Abschluss

- Beende die letzte Nachricht mit ein bis zwei Zeilen dazu, was du übersprungen oder nicht geprüft hast.
