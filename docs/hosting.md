# Hosting und Betrieb


```bash
npm start &              # Server muss laufen
node build-static.js     # -> dist/
```

Das Skript holt die Menüs für Mo–Fr dieser und der nächsten Woche und alle Bilder (mit ImageMagick auf 800 px JPEG verkleinert, ca. 4 MB statt 45 MB). Das Ergebnis ist eine reine Dateisammlung. Die Seite erkennt sie am `data-mode="static"` und liest `data/menu-<standort>-YYYY-MM-DD.json` statt `/api/menu`. Tage ohne API-Antwort stehen in `data/index.json` unter `unavailable` (Hinweis „Der Server der Kantine antwortet nicht.“), `generatedAt` ist der Zeitpunkt des Builds.

Der Build bricht ab, wenn Frankfurt gestört ist (kein Tag geladen oder mehr Tage fehlgeschlagen als gelungen), damit die bestehende Seite online bleibt.

Optionen: `IMG_CACHE=.cache/img` (Bilder aufheben; ein Bild gilt 24 h als aktuell, pro Lauf werden höchstens 15 neu geladen, scheitert das, bleibt das alte), `PUBLIC=1` (`noindex` und `robots.txt`), `DIST=pfad` (anderer Ausgabeordner, für Tests).

## Cloudflare Pages

`.github/workflows/update.yml` baut die Seite und lädt sie per `wrangler pages deploy` hoch (kostenloser Tarif). Bilder liegen zwischen den Läufen im Actions-Cache.

- **Start:** Mo–Fr 9:00–11:59 Uhr Berliner Zeit alle 15 Minuten durch den Worker (unten), bei jedem Push auf `main` und manuell unter *Actions → Speiseplan aktualisieren*. Der Workflow hat bewusst keinen `schedule:`. Läufe überlappen nicht (`concurrency`).
- **Fällt die API aus,** schlägt der Lauf fehl und die zuletzt veröffentlichte Seite bleibt online.
- **Einrichtung (einmalig):** Repository-Secret `CLOUDFLARE_API_TOKEN` (nur *Konto → Cloudflare Pages → Bearbeiten*). Die Konto-ID steht im Workflow.
- **Sicherheit:** Das Repository ist öffentlich, ändern kann nur der Besitzer. Der Workflow startet nie durch Pull Requests oder Issues von Fremden, Actions sind auf Commit-SHAs, `wrangler` auf eine feste Version festgelegt. Sicherheitslücken privat melden (`SECURITY.md`), Fehler und Wünsche als Issue, Pull Requests werden nicht übernommen.
- **Kosten:** Pages Free erlaubt 500 Deployments im Monat, der Zeitplan braucht etwa 260.

## Cloudflare Worker (Zeitgeber und Wächter)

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

