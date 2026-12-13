# Lablo IPTV: relay leg 555 opening prompt (written 2026-12-13 by leg 554)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `d9af4a88` (leg 554's 96b note) → `9fa51de8` → `a754a476` → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/` (copies in `<wt>/artifacts/554/`): `96a.patch` (green), `96b.patch` (**96b alone**, applies over 96a, checked), `96ab.patch` (both). None touches PR C's files.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): finish 96b's checks, parked
- Read RELAY under 96b (grep `Leg 554 (partial`): what is done and "Left, in order" (a)-(c).
- `git -C <wt> apply` 96a.patch, then 96b.patch.
- (a) `LABLO_E2E_MEDIA=1 pnpm --dir <wt> exec playwright test --project=playback-media e2e/player-media.spec.ts` (slow: 25 tests one at a time; leg 554 saw 8 pass) and `pnpm --dir <wt> exec playwright test -c playwright.web.config.ts e2e/sync-tvs-api.spec.ts` (Docker's web DB was up). Run each in the background into a log.
- (b) lint (CSS gate), whole `pnpm test`, root typecheck, `build:tv`, `verify:engines --self-test` (Docker), one at a time.
- (c) Look at `artifacts/screenshots/themes/en-light-{live,guide,sources}.png` and an Arabic live list (focused row's badge and progress, the guide's now line).
- Park again the same way: no `git stash`; build the patches from temp index files (`GIT_INDEX_FILE=… git read-tree HEAD`, `apply --cached 96a.patch`, `write-tree`; a second index with `add -A -- . ':!RELAY.md'`; `git diff --binary` the two trees), `test -s` them, then `git apply -R 96ab.patch` to clean the tree. Commit only the RELAY line.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then 96a's own PR from its patch (re-run `pnpm test`, lint, typecheck, `build:tv` on the new main; commit `feat(tv): onboarding.js and prayer.js out of main.js (step 96a)`; engines job runs). Then 96b from its patch once (a)-(c) above are green.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (96b built question 6's default: the memory ring dropped everywhere); native reviews.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 554's notes
- 96b's bar rule (memory `iptv-player-bar-first-focus`): first play after a load = `player/actions/1`, a later different channel = 0. Leg 553's spec list missed 18 of the 28 specs; the run's "Received" decided each.
- The full touched chromium set (36 specs, 136 tests) takes about 8.5 minutes; run it in the background and read failures with an awk over the log, not the whole log.
