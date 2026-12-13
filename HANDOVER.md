# Lablo IPTV: relay leg 551 opening prompt (written 2026-12-13 by leg 550)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `0ec78a5a` (96a parked, plan note) → `cd94a463` (leg 549's handover) → `410dbf44` → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## 1. PR C (step 94's last part; `<wt>/RELAY.md`, grep `94g4. Takedown`)
**Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily limit). If earlier: go on with 96a (section 2) **uncommitted**, and re-park it as below at your stop.
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. The project's way: secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload` + `20261219100000_takedown` + `20261221100000_site_notice`; admin `20261218100000_config_draft` + `20261220100000_store_submission` + `20261222100000_admin_setting` (`bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`). Check `AdminSetting`: three CHECKs (`_id`, `_zone`, `_weekStart`), `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit), then the live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` after 06:00 UTC, `/control`, `/takedowns`, `/releases`, `/notice`, `/security`, `/links`, `/settings` on joudy.lablo.net if set up; `/settings` shows "Cairo days … Sunday to Saturday" and the zone form; the website's names say "Not noted yet" until the first 06:00 UTC run), and lablo.net's home in `?lang=ar` with no banner. Tick 94g4, 94h (the optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.

## 2. Step 96a: main.js headroom (`<wt>/RELAY.md`, grep `96a. \*\*main.js headroom`: leg 550's note under it says what is done and what is left, in order)
- Start: `git -C <wt> apply C:/Users/Omarm/.claude/relay/iptv-20261101-214120/96a.patch` (copy in `<wt>/artifacts/550/96a.patch`; `apply --check` passed on `0ec78a5a`). It holds onboarding.js: main.js 494.8 → 474.0 KB on Tizen, 462.0 on webOS.
- Left: fix 3 cases in `tools/build/src/lazy-files.test.ts` (their own file lists lack onboarding.js); **4 KB more** off main.js on Tizen (pairing or prayer times: sizes and trade-offs in the note); `e2e/tv-bundle.spec.ts:375`; then the full checks listed in the note.
- Once PR C is merged, 96a gets its own PR (one PR per part, step 96).
- If you stop before PR C is open, park again: `git -C <wt> add -N <new files>`, `git -C <wt> diff --binary > …/96a.patch`, `git reset` those, `checkout --` and delete them, so the tree is clean for PR C.

## Open items for Omar (unchanged)
Vercel's daily limit (main-only now; his other projects share the account's 100/day); `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; the UX pass's 9 questions; native reviews. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700.

## Leg 550's notes
- The lesson about modules a lazy file shares is in memory (`iptv-lazy-file-shared-modules`): re-exports don't keep a module in main.js; use `LAZY_COPIES` or pass it from main.
- The plan file is still about 1.2 MB: the archiver moves only finished phases, and phases 25 and 26 are open.
