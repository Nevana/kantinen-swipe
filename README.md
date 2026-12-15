# Kantinen-Swipe

Die Tagesgerichte der Kantinen-Bistros als Kartenstapel, wählbar nach Standort (Frankfurt: Betriebsrestaurant, Campus Bistro, Pavillon; Düsseldorf: Betriebsrestaurant; Hannover: Betriebsrestaurant): rechts wischen ist Like, links wischen ist Nope. Am Ende siehst du alle gelikten Gerichte, gruppiert nach Bistro.

> Die App nutzt inoffiziell eine öffentliche, nicht dokumentierte API. Öffentlich gehostet wird nur die statische Version: Sie fragt die API nach festem Zeitplan ab (siehe [docs/hosting.md](docs/hosting.md)), nie pro Besucher. Die Seite ist für Suchmaschinen gesperrt und als inoffiziell gekennzeichnet.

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


## Mehr

| Thema | Datei |
|---|---|
| Bedienung, Filter, Easter Eggs | [docs/bedienung.md](docs/bedienung.md) |
| Statischer Build, Cloudflare Pages, Worker | [docs/hosting.md](docs/hosting.md) |
| Endpunkte, Upstream-Daten, neuer Standort | [docs/api.md](docs/api.md) |
| Kategorien, Ernährung, Nährwerte, KI | [docs/naehrwerte.md](docs/naehrwerte.md) |
| Dateiübersicht | [docs/dateien.md](docs/dateien.md) |

Fehler und Wünsche als Issue, Pull Requests werden nicht übernommen. Sicherheitslücken privat melden (`SECURITY.md`).
