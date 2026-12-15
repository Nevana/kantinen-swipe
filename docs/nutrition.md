# Categories, diet and nutrition

## Categories

Every dish has a `category` (main dish, soup, salad, side, dessert, snack, drink). It is derived from the till slot (`CATEGORY_RULES` in `server.js`, e.g. "Pasta 1 BR / F" → main dish, "Tagessuppe" → soup; in Düsseldorf "Kochstudio"/"Manufaktur"/"Klassiker", in Hannover "Veggie / H", "Global / H", "Aktion / H" → main dish). If no rule matches, the till's article list decides (64 → main dish, 68 → side).

## Diet

`diet.js` classifies each dish as `vegan`, `vegetarisch`, `fisch` or `fleisch`, in this order: the canteen's label, "vegan/veggie/vegetarisch" in the name, meat keyword (`MEAT`), fish keyword (`FISH`) or allergen fish/crustaceans/molluscs, otherwise "probably vegetarian" (`dietGuess: true`, gray note). Fix mistakes with a keyword in `MEAT` or `FISH`.

## Nutrition estimates

The API provides no nutrition data. `kcal.js` estimates **calories, protein and fat** with a building-block approach: `TERMS` maps terms in name and description to a role (dish, main component, filling side, vegetable, extra, sweet, soup, drink) and to kcal, protein and fat per portion.

- Main dish = finished dish + 40 % of the main component, or main component + side, plus extras and vegetables. It lies at 400–1400 kcal, 10–80 g protein and 5–90 g fat. Values are rounded, and the fat never supplies more energy than the kcal.
- If no term matches, the value is `null` (likewise for the salad bar and salad by weight). There is no estimate by price.
- "klein" in the name counts 60 %, "(Groß)" on soup ×1.6.
- **Rough guides (±30 %), not manufacturer data.** Fix wrong values in `TERMS`; the order of the list does not matter.
- Fields in the menu JSON: `kcal`, `protein`, `fat` (each `number | null`).

## AI nutrition (optional, OpenRouter)

`llm-nutrition.js` lets a free OpenRouter model estimate. It runs only in the build, never per visitor, and the dev server does not use it.

- **Filling gaps:** dishes without a building-block value are asked in bulk (at most 40 per request, 2 requests per run). Results are in `.cache/nutrition.json` (in the workflow via `actions/cache`, location via `NUTRITION_CACHE`); each dish is asked only once. Numbers are validated (kcal 30–2000, protein/fat ≤ 150 g). Errors do not stop the build.
- **Cross-check:** the AI also estimates dishes the building blocks know (at most 4 requests per run, off with `KI_VERGLEICH=0`). The build log shows the median deviation and the largest outliers, so `TERMS` can be improved in a targeted way.
- **AI wins on large deviation:** if it differs by more than `KI_SCHWELLE` percent in kcal (default 10, `aus` disables), its values apply, and the dish carries `nutritionSource: "ki"` and the "KI" chip; the detail view explains it.
- **Setup:** GitHub secret `OPENROUTER_API_KEY` and variable `OPENROUTER_MODEL` (models ending in `:free`, several comma-separated as fallback when throttled). If either is missing, everything runs without AI. Locally: `OPENROUTER_API_KEY=… OPENROUTER_MODEL=… node build-static.js`.
