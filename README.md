# Kantinen-Swipe

The daily dishes of the canteen bistros as a card stack, selectable by location (Frankfurt: Betriebsrestaurant, Campus Bistro, Pavillon; Düsseldorf: Betriebsrestaurant; Hannover: Betriebsrestaurant). Swipe right to like, left to nope. At the end you see all liked dishes, grouped by bistro.

> The app unofficially uses a public, undocumented API. Only the static version is hosted publicly: it queries the API on a fixed schedule (see [docs/hosting.md](docs/hosting.md)), never per visitor. The site is blocked for search engines and marked as unofficial. The UI is in German.

## Getting started

Requires **Node.js ≥ 20**. There are no dependencies, `npm install` is not needed.

```bash
npm start          # or: node server.js
# → http://localhost:3000
```

Change the port with `PORT=8080 npm start`.

**Behind an HTTP proxy** (corporate network, sandbox): Node's built-in `fetch` only honors `HTTPS_PROXY` with
`NODE_USE_ENV_PROXY=1` (from Node 22.21 / 24.5):

```bash
NODE_USE_ENV_PROXY=1 npm start
```

The server must be able to reach the upstream API. `UPSTREAM_URL=…` sets a different address (only for tests with a fake API, `test/location.test.js`).

## More

| Topic | File |
|---|---|
| Usage, filters, easter eggs | [docs/usage.md](docs/usage.md) |
| Static build, Cloudflare Pages, Worker | [docs/hosting.md](docs/hosting.md) |
| Endpoints, upstream data, adding a location | [docs/api.md](docs/api.md) |
| Categories, diet, nutrition estimates, AI | [docs/nutrition.md](docs/nutrition.md) |
| Anonymous statistics (Supabase) | [docs/statistics.md](docs/statistics.md) |
| File overview | [docs/files.md](docs/files.md) |

Report bugs and requests as an issue; pull requests are not accepted. Report security vulnerabilities privately (`SECURITY.md`).
