# Usage

The UI is German; quoted button and label names below are the German UI texts.

- **Rating:** drag the card, use the ✗ / ♥ buttons or ← / →. ↶ (`z`/Backspace) undoes the last rating. Ratings are stored per day in `localStorage` (`swipe:YYYY-MM-DD`). Reset asks via a custom dialog (no `confirm()`, embedded pages block it).
- **Date:** week bar (Mon–Fri of this and next week) or date picker. Defaults to today (Europe/Berlin), also in the URL (`#2026-12-08`).
- **Location:** the tile "📍 FFM" switches between Frankfurt, Düsseldorf (DUS) and Hannover (HAN). On the first visit the browser asks for the location and picks the nearest canteen (at most 100 km, otherwise Frankfurt). Coordinates stay on the device; the manual choice is stored (`swipe-location`) and wins.
- **Filters:** "Kategorien" (multi-select, default main dishes only, `swipe-filter`), "Ernährung" (all, pescetarian, vegetarian, vegan, `swipe-diet`) and "▦ Alle" (full-screen overview of the day, grouped by category, sorted by calories).
- **Order:** the stack starts with the lowest-calorie dish; dishes without an estimate come last.
- **Card:** chips for calories, protein and fat (estimates, see [nutrition.md](nutrition.md)) or "Nährwerte unbekannt" (nutrition unknown). Tapping the area below the picture opens the detail view with allergens and additives spelled out.
- **Overview at the end:** favorites grouped by bistro; ✕ removes a favorite (counts as nope). With no likes, suggestions from the surroundings appear (`public/nearby.js`, links to Google Maps, deliberately without distances or opening hours).
- **Design:** 🎨 opens one menu with system/light/dark (`swipe-theme`, unset for system) and three colour themes (`swipe-palette`). `theme-init.js` runs before the first paint.
- **Misc:** short intro on the first visit (`swipe-intro`), pull-to-refresh, idle hint (after 7 s a like/nope pops up, any input cancels it), home-screen app (on iPhone with its own storage). With "reduce motion" the animations are dropped.
- **Easter eggs:**
  - *Fettsack mode* (type `fettsack` or tap the date 5×): only the heaviest dishes, nope counts as like. Ratings made there are not saved.
  - *Tablett-Rush* (🎮, `mahlzeit`, or 5× on the progress counter): catch-the-food minigame with combo, levels and high scores. Full-screen stage (framed portrait panel from tablet size), glass HUD with level progress, vector tray on a counter, warning rings around items to avoid, results screen with rank progress (`swipe-game-best`, `swipe-game-top`), code in `public/game.js`. The UI tests play through it; `GAME_SHOTS=<folder> npm test` saves screenshots.

## Statistics

If the site has Supabase configured, the header shows 📊 and the summary "📊 Was mögen die anderen?". On the first visit the app asks for consent; nothing is sent before a "Ja". Tapping a dish in the favourites opens its details, tapping the picture shows it large. `stats.html` is a dashboard that refreshes every minute: key figures with sparklines, ratings per day (likes/nopes), like rate over time (line), ratings by diet (donut), Tablett-Rush leaderboard (top 5 for week, month and records; no names), top 5 and flop 3 dishes of the week, like rate by category, diet or bistro (one panel with tabs), likes by calories and your own streak (computed only in your browser) with a switch for consent. Pull down to reload, as in the app. With an older database schema, panels that need newer data say so instead of showing empty charts. Hover or tap a chart for exact values. There you can change your consent. Everything is anonymous, the leaderboard shows no names. Details: [statistics.md](statistics.md).
