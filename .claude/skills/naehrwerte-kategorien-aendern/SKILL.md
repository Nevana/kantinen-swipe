---
name: naehrwerte-kategorien-aendern
description: Korrigiert falsche Kategorien, Ernährungsform (vegan/vegetarisch/Fisch/Fleisch) oder Kalorien/Protein/Fett eines Gerichts. Nutzen, wenn ein Gericht falsch eingeordnet oder falsch geschätzt wird.
---

# Nährwerte, Diät und Kategorien ändern

Zuständige Dateien: `server.js` (`CATEGORY_RULES`), `diet.js` (`MEAT`, `FISH`), `kcal.js` (`TERMS`), Doku `docs/nutrition.md`.

## Ablauf

1. Das Gericht samt Beschreibung und Kassenplatz (Slot) vom Nutzer erfragen oder im Menü-JSON finden.
2. Ursache klären: falsches Stichwort, fehlendes Stichwort oder falsche Regel?
3. **Nur ein Stichwort ergänzen oder korrigieren**, keine Sonderfälle im Code (Reihenfolge in `TERMS` ist egal).
   - Kategorie: `CATEGORY_RULES`
   - Ernährung: `MEAT` / `FISH`
   - Kalorien, Protein, Fett: `TERMS` (Rolle, kcal, Protein, Fett je Begriff)
4. Test in `test/kcal.test.js`, `test/diet.test.js`, `test/protein.test.js` oder `test/fat.test.js` ergänzen: das Gericht aus dem Fehlerfall als Fall aufnehmen.
5. `docs/nutrition.md` auf Englisch mitziehen, wenn sich Regeln oder Grenzen ändern.
6. `npm test` ausführen.

## Grenzen

- Kalorienwerte bleiben als Schätzung (±30 %) gekennzeichnet.
- Wenn kein Begriff passt, bleibt der Wert `null`. Keine Schätzung über den Preis.
- Format des Menü-JSON nicht ändern, sonst auch `build-static.js` anpassen.
