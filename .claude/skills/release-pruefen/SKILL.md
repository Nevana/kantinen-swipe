---
name: release-pruefen
description: Prüfliste vor Commit und Push, inklusive Workflow und Scheduler. Nutzen, bevor etwas committet oder gepusht wird, oder wenn .github/workflows/update.yml oder scheduler/ geändert wird.
---

# Vor Commit und Push

1. `npm test` ausführen, nur bei vollem Grün weitermachen. Fehler beheben, Tests nie löschen oder abschwächen. Wenn Playwright fehlt und UI-Tests übersprungen wurden: das in der Abschlussnachricht sagen.
2. Commit kurz und deutsch, ein logischer Schritt pro Commit. Gepushte Commits nicht umschreiben.
3. **Ein Push auf `main` startet den Deploy** (Cloudflare Pages). Nur pushen, wenn der Nutzer es will. Pull Requests nur auf Anfrage.
4. Keine Secrets oder Tokens committen.

## Bei Änderungen an `.github/workflows/update.yml`

- Kein `schedule:`/`cron:` einführen, `workflow_dispatch` nicht entfernen. Den Zeitplan liefert der Worker in `scheduler/`.
- Fremde Actions auf Commit-SHAs festgenagelt lassen, `wrangler` auf fester Version. Token nur im Upload-Schritt.
- Nie auf Pull Requests oder Issues von Fremden reagieren lassen.

## Bei Änderungen an `scheduler/`

- Wirkt erst nach `wrangler deploy` durch den Besitzer: das in der Abschlussnachricht sagen.
- Aktionskontingente beachten (500 Cloudflare-Deployments im Monat). Test: `test/scheduler.test.js`.
