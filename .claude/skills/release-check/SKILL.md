---
name: release-check
description: Checklist before commit and push, including workflow and scheduler. Use before committing or pushing, or when .github/workflows/update.yml or scheduler/ is changed.
---

# Before commit and push

1. Run `npm test` and continue only when everything is green. Fix failures, never delete or weaken tests. If Playwright is missing and UI tests were skipped, say so in the final message.
2. Commits are short and in German, one logical step each. Do not rewrite pushed commits.
3. **A push to `main` starts the deploy** (Cloudflare Pages). Push only when the user wants it. Pull requests only on request.
4. Never commit secrets or tokens.

## When changing `.github/workflows/update.yml`

- Do not add `schedule:`/`cron:`, do not remove `workflow_dispatch`. The schedule comes from the worker in `scheduler/`.
- Keep third-party actions pinned to commit SHAs, `wrangler` on a fixed version. The token only in the upload step.
- Never let it react to pull requests or issues from strangers.

## When changing `scheduler/`

- Takes effect only after `wrangler deploy` by the owner: say so in the final message.
- Mind the action quotas (500 Cloudflare deployments per month). Test: `test/scheduler.test.js`.
