# Sicherheit

Kantinen-Swipe ist ein inoffizielles Hobbyprojekt ohne Konten und ohne Server-Datenbank. Bewertungen liegen nur im `localStorage` des Browsers.

## Sicherheitslücke melden

Bitte **nicht** als öffentliches Issue. Nutze stattdessen im Repository **Security → Report a vulnerability** (privater Hinweis über GitHub). Ich antworte so schnell es geht.

## Geltungsbereich

- Der Server (`server.js`) und die statische Seite auf Cloudflare Pages.
- Der Deploy-Workflow `.github/workflows/update.yml`.

Nicht im Geltungsbereich: die dahinterliegende Upstream/Upstream-API (gehört Dritten) und Probleme, die nur lokal mit manipuliertem Browser auftreten.

## Maßnahmen im Repository

- Keine Laufzeit-Abhängigkeiten (nur Node-Standardbibliothek).
- Actions im Workflow sind auf Commit-SHAs festgenagelt, Dependabot hält sie aktuell.
- Workflow-Rechte standardmäßig nur `contents: read`; der Cloudflare-Token steht nur im Upload-Schritt.
- Keine Pull-Request- oder Issue-Trigger, damit Fremde keinen Code mit Secrets ausführen können.
- Eingaben (Datum, IDs) werden an Vertrauensgrenzen validiert; Bilder nur für die Bistros aus der Whitelist.
- Die Seite ist für Suchmaschinen gesperrt und als inoffiziell gekennzeichnet.
