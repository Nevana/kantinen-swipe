# Anonymous statistics (Supabase)

Optional. Without the `SUPABASE_*` variables the app behaves exactly as before: `config.json` is `{}`, no requests, no stats link.

## What is collected

| Data | When | Table |
|---|---|---|
| Rating: menu date, location, restaurant, dish name, category, diet, estimated kcal, like or nope | every swipe (not in "Fettsack" mode) | `votes` |
| Game round: score, catches, best combo, level, play time, location (no name) | every round with at least 1 point | `game_rounds` |
| AI cross-check per day: dishes, compared dishes, median deviation (kcal/protein/fat), replaced dishes, threshold | build (workflow), one row per day | `nutrition_runs` |

There is **no name, no device ID, no account, no IP address and no cookie** in the data. Undo, reset and "remove from favourites" delete the matching row: the random row ID is kept next to the ratings in `localStorage` (`swipe:YYYY-MM-DD` → `votes`). The streak on the stats page is computed only in the browser from the local ratings.

**Consent first:** nothing is sent until the user agrees. When the statistics are configured, the app asks once (own dialog, both answers equally prominent); closing it without an answer asks again next visit. The answer lives in `localStorage` `swipe-stats` (`ja` / `aus`; missing = not asked, nothing is sent). The stats page shows the same question and a switch to change it later. Everyone can view the statistics either way. There are no names or nicknames anywhere; an old `swipe-nick` entry is deleted when the stats page opens. Supabase itself (as hosting provider) sees IP addresses in its request logs; pick an EU region for the project.

## Security model

The publishable key is public by design (it ships in `config.json`). So the role `anon` has **no** table access at all: RLS is on, there are no policies, and all table privileges are revoked. The browser can only call these functions (`security definer`, fixed `search_path`):

| Function | Purpose |
|---|---|
| `submit_vote(...) → uuid` | Validates and stores one rating, returns its ID. Dates only ±14 days, known categories and diets only. |
| `undo_vote(id) → boolean` | Deletes one rating by its random ID (within 14 days). |
| `submit_round(...) → { week, all }` | Stores a round if it is plausible (level = score/8 + 1, at most 13 points per catch, at most 4 catches per second). A nickname from older pages is accepted but never stored. Returns the rank this week and overall. About every 50th write also runs `stats_prune()`. |
| `public_stats(location) → json` | Aggregates only: totals (incl. today, record, average score), leaderboards (week/month/records, top 5 rounds without names), daily series for 30 days, likes/nopes per 200-kcal bin, like rate by category, diet and bistro, top 5 and flop 3 dishes this week. The AI cross-check history stays in `nutrition_runs` and is not shown publicly. |

Both write functions refuse new rows when more than 600 ratings or 60 rounds arrived in the last minute (crude flood guard). A determined person can still post fake scores within the plausible range; delete them in the Table Editor if needed.

The build writes `nutrition_runs` with the **secret** key (role `service_role`) in a separate workflow step. The secret key never reaches the site: `build-static.js` and `server.js` refuse to start if `SUPABASE_PUBLISHABLE_KEY` holds a secret key.

## Retention

The database cleans itself: `stats_prune()` deletes ratings and game rounds older than 31 days (the dashboard shows at most 30), keeps the ten best rounds of all time as records, and keeps the AI cross-check history for 90 days. It runs on about every 50th write and once at the end of `schema.sql`; it cannot be called with the public key. The leaderboard has three tabs: this week, this month, records (all time).

Reset, undo and "remove from favourites" delete the matching ratings right away, so swiping, resetting and swiping again does not inflate the numbers. A person who bypasses the app and calls the API directly could still add fake ratings within the flood guard; the data is anonymous, so they cannot be told apart.

## Setup

1. Supabase project (EU region recommended). In the dashboard open **SQL Editor**, paste [`supabase/schema.sql`](../supabase/schema.sql) and run it. Running it again later is safe (functions are replaced, data stays). **Run it again after every change to the file**, otherwise the dashboard misses the new figures (it shows "Noch keine Daten" there).
2. **Project Settings → API Keys**: copy the project URL, the *publishable* key and the *secret* key.
3. GitHub repository → *Settings → Secrets and variables → Actions*:
   - Variables: `SUPABASE_URL` (e.g. `https://abcd.supabase.co`), `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`)
   - Secret (optional, only for the AI cross-check history): `SUPABASE_SECRET_KEY` (`sb_secret_…`)
4. Run the workflow (*Actions → Speiseplan aktualisieren → Run workflow*). The site then has `config.json`, the CSP allows the Supabase origin (`connect-src`), and the summary shows "📊 Was mögen die anderen?" which opens `stats.html`.

Locally: `SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… npm start`. Legacy `anon` JWT keys work too (they are additionally sent as `Authorization: Bearer`).

## Not included

- Syncing favourites and preferences across devices: that needs an identity (login or a sync code) and would end the "no ID" promise. Possible later as an opt-in.
