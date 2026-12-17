# API and data

| Endpoint | Description |
|---|---|
| `GET /api/menu?date=YYYY-MM-DD&location=ffm` | Dishes of the day from all bistros of the location (`ffm` default, `dus`, `han`) with prices, labels, allergens. A failed bistro ends up in `errors[]`, the others still arrive. Invalid date (more than 31 days back or 62 ahead) or location: 400. All bistros failed: 502. Cache 10 min. |
| `GET /api/image/:restaurantId/:detailId` | Dish image, only for whitelisted bistros (else 400) and only for dishes from the menu (else 404). Cache 24 h. |
| `GET /config.json` | Supabase URL and publishable key for the anonymous statistics (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`); `{}` if not set (statistics off). The static build writes it as `dist/config.json`. See [statistics.md](statistics.md). |
| everything else | static files from `public/` |

All responses carry security headers from `headers.js` (statically as `dist/_headers`); with Supabase configured, its origin is added to `connect-src`. The server cache is limited to 500 entries.

## Adding a location

1. Restaurant ID via `GET <API base>/Restaurant/v1/restaurants` (base as in `server.js`).
2. Screen ID: try `GET /DigitalSignage/v1/screen/<n>/article?restaurantId=<id>&date=…` for various `n`; the screen with all daily dishes is the right one. It does not depend on `restaurantId`.
3. Add an entry in `locations.js`, the name in `LOCATIONS` (`public/app.js`), the place in `NEARBY_ORTE` (`public/nearby.js`). If `name` only holds a slot name, set `dishFromDescription: true` and add slot keywords to `CATEGORY_RULES`.

## Processing upstream data

- Discarded: entries without `articleDetail`, with `isPageBreak` or `isRefund` (deposit).
- The name is `articleDetail.name` without a repeated description. In Düsseldorf and Hannover `name` is only the till slot, the dish is in `guestDescription` (`dishFromDescription` in `locations.js`).
- Prices (internal/external) come per bistro and day from `POST /Articles/v1/price`. The level for external differs per location (`priceExternLevel` in `locations.js`, IDs under `GET /Configuration/v1/priceLevels?restaurantId=…`).
- **Closed days:** the API returns permanent articles (salad bar, fruit salad, fries; validity > 14 days) on every day. If a bistro has only those, it counts as closed.
