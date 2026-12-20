---
name: statische-version-pruefen
description: Prüft die statische Version (build-static.js, dist/) nach Änderungen am Menü-JSON, an Bildpfaden oder am Build. Nutzen, wenn server.js oder build-static.js angefasst wurden.
---

# Statische Version prüfen

Die statische Seite liest `data/menu-<standort>-YYYY-MM-DD.json` statt `/api/menu` (`data-mode="static"`).

## Ablauf

1. Jede Änderung am Menü-JSON oder an Bildpfaden in `server.js` **und** `build-static.js` nachziehen.
2. Server starten (freier Port, bei Proxy `NODE_USE_ENV_PROXY=1`), dann `node build-static.js` → `dist/`. `dist/` nie committen.
3. Wenn die Upstream-API nicht erreichbar ist, lässt sich der Build nicht prüfen. Das offen sagen, nie behaupten, es hätte geklappt. Dann nur `test/build.test.js` und `test/static.test.js` ausführen.
4. Die API nie pro Besucher abfragen. Cache-Zeiten in `server.js` nicht verkürzen. Ausgefallene Bistros kommen in `errors[]`, Fehler werden nicht gecacht.
5. `/api/image/:restaurantId/:detailId` nur für Bistros aus `RESTAURANTS` zulassen, Datum und IDs validieren.
6. Neue Endpunkte oder Variablen in `docs/api.md`, `docs/files.md`, `docs/hosting.md` dokumentieren (Englisch).
7. `npm test` ausführen. Eigenen Server beenden.
