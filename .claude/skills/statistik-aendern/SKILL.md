---
name: statistik-aendern
description: Ändert die anonyme Statistik (public/supa.js, supabase/schema.sql, Statistikseite). Nutzen bei neuen Feldern, Funktionen oder Auswertungen, bei denen Datenschutz eingehalten werden muss.
---

# Anonyme Statistik ändern

Dateien: `public/supa.js`, `public/stats.html`, `public/stats-page.js`, `supabase/schema.sql`, `docs/statistics.md`. Test: `test/stats.test.js`.

## Muss immer gelten

- Keine Namen, keine Geräte-ID, kein Fingerprint, keine IP in den Daten.
- Senden erst nach Einwilligung (`swipe-stats` = `ja`).
- Die Rolle `anon` bekommt nie direkten Tabellenzugriff, nur geprüfte Funktionen; lesend nur Summen.
- Ohne `config.json` läuft die App unverändert.

## Ablauf

1. Neue Felder **gleichzeitig** in `submit_*` (SQL) und im Client ändern.
2. `schema.sql` muss erneut ausführbar bleiben (idempotent: `create or replace`, `if not exists`).
3. `docs/statistics.md` auf Englisch aktualisieren.
4. Test in `test/stats.test.js` ergänzen. `npm test` ausführen.
5. Hinweis an den Nutzer: Das Schema wirkt erst, wenn er es in Supabase erneut ausführt.
