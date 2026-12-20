---
name: nutrition-categories
description: Fixes wrong categories, diet type (vegan/vegetarian/fish/meat) or calories/protein/fat of a dish. Use when a dish is misclassified or its estimate is off.
---

# Change nutrition, diet and categories

Relevant files: `server.js` (`CATEGORY_RULES`), `diet.js` (`MEAT`, `FISH`), `kcal.js` (`TERMS`), docs in `docs/nutrition.md`.

## Steps

1. Ask the user for the dish with description and till slot, or find it in the menu JSON.
2. Find the cause: wrong keyword, missing keyword or wrong rule?
3. **Only add or correct a keyword**, no special cases in code (order in `TERMS` does not matter).
   - Category: `CATEGORY_RULES`
   - Diet: `MEAT` / `FISH`
   - Calories, protein, fat: `TERMS` (role, kcal, protein, fat per term)
4. Add a test in `test/kcal.test.js`, `test/diet.test.js`, `test/protein.test.js` or `test/fat.test.js`: use the failing dish as a case.
5. Update `docs/nutrition.md` (in English) if rules or limits change.
6. Run `npm test`.

## Limits

- Calorie values stay marked as an estimate (±30 %).
- If no term matches, the value stays `null`. No estimate by price.
- Do not change the menu JSON format, otherwise adjust `build-static.js` as well.
