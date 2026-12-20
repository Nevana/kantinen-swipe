---
name: statistics-changes
description: Changes the anonymous statistics (public/supa.js, supabase/schema.sql, statistics page). Use for new fields, functions or evaluations where privacy rules must hold.
---

# Change the anonymous statistics

Files: `public/supa.js`, `public/stats.html`, `public/stats-page.js`, `supabase/schema.sql`, `docs/statistics.md`. Test: `test/stats.test.js`.

## Always hold

- No names, no device ID, no fingerprint, no IP in the data.
- Send only after consent (`swipe-stats` = `ja`).
- The role `anon` never gets direct table access, only vetted functions; read access only to totals.
- Without `config.json` the app runs unchanged.

## Steps

1. Change new fields **at the same time** in `submit_*` (SQL) and in the client.
2. `schema.sql` must stay re-runnable (idempotent: `create or replace`, `if not exists`).
3. Update `docs/statistics.md` (in English).
4. Add a test in `test/stats.test.js`. Run `npm test`.
5. Tell the user: the schema only takes effect once they run it again in Supabase.
