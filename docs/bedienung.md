# Bedienung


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

