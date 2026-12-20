---
name: static-build-check
description: Checks the static version (build-static.js, dist/) after changes to the menu JSON, image paths or the build. Use when server.js or build-static.js was touched.
---

# Check the static version

The static site reads `data/menu-<location>-YYYY-MM-DD.json` instead of `/api/menu` (`data-mode="static"`).

## Steps

1. Apply every change to the menu JSON or image paths in `server.js` **and** `build-static.js`.
2. Start the server (free port, `NODE_USE_ENV_PROXY=1` behind a proxy), then run `node build-static.js` → `dist/`. Never commit `dist/`.
3. If the upstream API is unreachable, the build cannot be checked. Say so openly, never claim it worked. Then run only `test/build.test.js` and `test/static.test.js`.
4. Never query the API per visitor. Do not shorten cache times in `server.js`. A failed bistro goes into `errors[]`, errors are not cached.
5. Allow `/api/image/:restaurantId/:detailId` only for bistros in `RESTAURANTS`, validate date and IDs.
6. Document new endpoints or variables in `docs/api.md`, `docs/files.md`, `docs/hosting.md` (in English).
7. Run `npm test`. Stop your own server.
