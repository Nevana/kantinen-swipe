# Security

Kantinen-Swipe is an unofficial hobby project with no accounts. Ratings are stored in the browser's `localStorage`. If configured, anonymous ratings and game scores also go to a Supabase database (no device ID, no account; see [docs/statistics.md](docs/statistics.md)).

## Reporting a vulnerability

Please do **not** open a public issue. Instead use **Security → Report a vulnerability** in the repository (private report via GitHub). I will respond as soon as I can.

## Scope

- The server (`server.js`) and the static site on Cloudflare Pages.
- The Supabase schema (`supabase/schema.sql`).
- The deploy workflow `.github/workflows/update.yml`.

Out of scope: the upstream API behind it (owned by third parties) and issues that only occur locally with a tampered browser.

## Measures in the repository

- No runtime dependencies (Node standard library only).
- Actions in the workflow are pinned to commit SHAs, Dependabot keeps them and `wrangler` (`deploy/`) up to date.
- Workflow permissions default to `contents: read` only; the Cloudflare token is present only in the upload step.
- No pull-request or issue triggers, so strangers cannot run code with secrets.
- Inputs (date, IDs) are validated at trust boundaries; images only for the whitelisted bistros.
- The site is blocked for search engines and marked as unofficial.
- Supabase: the public key has no table access (RLS on, no policies, privileges revoked); writes and reads go only through validating functions that return aggregates. The secret key exists only as a workflow secret, and the build refuses to ship a secret key.
