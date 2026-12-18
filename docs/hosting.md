# Hosting and operation

```bash
npm start &              # server must be running
node build-static.js     # -> dist/
```

The script fetches the menus for Mon–Fri of this and next week and all images (shrunk to 800 px JPEG with ImageMagick, about 4 MB instead of 45 MB). The result is a plain set of files. The page recognizes it by `data-mode="static"` and reads `data/menu-<location>-YYYY-MM-DD.json` instead of `/api/menu`. Days without an API response are listed in `data/index.json` under `unavailable` (the page shows "Der Server der Kantine antwortet nicht."); `generatedAt` is the build time.

The build aborts if Frankfurt is failing (no day loaded, or more days failed than succeeded), so the existing site stays online.

Optional anonymous statistics: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (repository variables) write `dist/config.json` and allow Supabase in the CSP; `STATS_RUN=file` writes the AI cross-check figures, which the workflow uploads with the secret `SUPABASE_SECRET_KEY`. Setup in [statistics.md](statistics.md).

Options: `IMG_CACHE=.cache/img` (keep images; an image counts as fresh for 24 h, at most 15 are refetched per run, and if that fails the old one stays), `PUBLIC=1` (`noindex` and `robots.txt`), `DIST=path` (different output folder, for tests).

## Cloudflare Pages

`.github/workflows/update.yml` builds the site and uploads it with `wrangler pages deploy` (free tier). Images are kept in the Actions cache between runs.

- **Triggers:** Mon–Fri 9:00–11:59 Berlin time every 15 minutes via the Worker (below), on every push to `main`, and manually under *Actions → Speiseplan aktualisieren*. The workflow deliberately has no `schedule:`. Runs do not overlap (`concurrency`).
- **If the API is down,** the run fails and the last published site stays online.
- **Setup (once):** repository secret `CLOUDFLARE_API_TOKEN` (only *Account → Cloudflare Pages → Edit*). The account ID is in the workflow.
- **Security:** the repository is public, only the owner can change it. The workflow never starts from pull requests or issues by strangers; actions are pinned to commit SHAs and `wrangler` to a fixed version. Report vulnerabilities privately (`SECURITY.md`); bugs and requests as an issue; pull requests are not accepted.
- **Cost:** Pages Free allows 500 deployments per month, the schedule needs about 260.

## Cloudflare Worker (timer and watchdog)

GitHub's `schedule:` starts late or not at all. So a Worker (`scheduler/worker.js`, cron in `wrangler.toml`) triggers the workflow via `workflow_dispatch`.

- **Schedule:** Cloudflare cron only knows UTC. It runs Mon–Fri 7–10 UTC (minutes 7, 22, 37, 52); `worker.js` only starts the workflow when it is 9:00–11:59 in Berlin. To change the window: `imZeitfenster` in `worker.js`, and `crons` in `wrangler.toml` if needed.
- **Watchdog:** at 12:30 Berlin time it reads `SITE_URL/data/index.json` and asks GitHub (with the same `GITHUB_TOKEN`) for today's `workflow_dispatch` runs. It sends a mail (Cloudflare Email Routing, binding `MAIL`) if the build is not from today, the file is missing, the site does not respond, the Worker started no run today, all of today's runs failed, or GitHub rejects the token (expired). The GitHub check matters because a push to main also builds: on such a day `generatedAt` looks fine even when the Worker is down.
- **Setup (once):**
  ```bash
  cd scheduler
  npx wrangler secret put GITHUB_TOKEN   # fine-grained PAT, this repo only, Actions: Read and write
  npx wrangler secret put MAIL_FROM      # sender on the domain with Email Routing
  npx wrangler secret put MAIL_TO        # confirmed destination address
  npx wrangler deploy
  ```
  The secrets live only at Cloudflare, never in the repo. Afterwards check in the Actions tab that runs with "workflow_dispatch" arrive.
- **Nothing starts anymore:** usually the token expired (GitHub answers 401). Create a new one and repeat `wrangler secret put GITHUB_TOKEN`. Errors are under Workers → `kantinen-swipe-scheduler` → Logs.
- **Manual deploy:** the workflow does not deploy the Worker; changes to `scheduler/` need `wrangler deploy`.
