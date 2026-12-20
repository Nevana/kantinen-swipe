---
name: frontend-aendern
description: Ändert die Oberfläche in public/ (HTML, CSS, JS) mobile first und prüft sie bei 390×844 und 360×740, Hell/Dunkel, Kontrast und Bedienung. Nutzen bei jeder Änderung an public/.
---

# Frontend ändern

Dateien: `public/` (`app.js`, `styles.css`, `index.html`, `theme-init.js` …). Tests: `test/ui.test.js`, `test/contrast.test.js`.

## Ablauf

1. Änderung umsetzen. Desktop bleibt unverändert, außer der Nutzer wünscht es.
2. Server auf freiem Port starten (`PORT=… npm start`, Port vorher mit `lsof -iTCP:<port> -sTCP:LISTEN` prüfen) und die Ansicht per Playwright prüfen:
   - 390×844 und 360×740 mit Touch-Emulation sowie Querformat
   - Hell und Dunkel
   - kein seitliches Scrollen, Tap-Ziele ≥ 40×40 px, Eingabefelder ≥ 16 px, keine Überlappung
3. Bedienung per Touch, Maus und Tastatur (←/→, `z`/Backspace, Esc) muss erhalten bleiben. Sichtbarer Tastaturfokus, kein `outline: none` ohne Ersatz.
4. Kontrast: Text ≥ 4,5:1, Icons ≥ 3:1. Neue Farben in `test/contrast.test.js` eintragen. Füllung mit weißem Text (`--accent`, `--like`, `--nope-fill`) und Text auf Fläche (`--accent-text`, `--like-text`) sind getrennte Variablen.
5. `theme-init.js` läuft vor dem ersten Zeichnen, dort nichts nachladen.
6. Kein `confirm()`/`alert()`, den eigenen Dialog nutzen. Keine veraltbaren Angaben (Öffnungszeiten, Gehzeiten, Entfernungen).
7. `localStorage`-Schlüssel (`swipe:YYYY-MM-DD`, `swipe-filter`, `swipe-theme` …) nie umbenennen.
8. UI-Test in `test/ui.test.js` ergänzen (gemockte API, ohne Netz). Screenshots in `screenshots/` nur, wenn sich die Ansicht sichtbar ändert.
9. `npm test` ausführen. Eigenen Server beenden.
