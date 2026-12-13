# Lablo IPTV: relay leg 548 opening prompt (written 2026-12-13 by leg 547)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `a3539189` (94h4, pushed) → `4aba6763` (3 progress rows archived) → `e6ef6e9a` → `ae28f2f5` (94h3) → … → `ada1948a` (PR #33's merge = `origin/main`).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## First: PR C (step 94g4's note in `<wt>/RELAY.md`, grep `94g4. Takedown`)
1. **Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily deploy limit). If earlier, build 94h5 (below) and commit it when green (it rides in PR C too).
2. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-**94h4**, any later green 94h part, docs. All local checks green as of `a3539189`. Open it the project's way (secrets scan, range form `origin/main..HEAD`; flip public alone; `gh pr create`, the text lists 94h1-94h4; `relay.py pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
3. Before the merge, **five** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload` + `20261219100000_takedown` + `20261221100000_site_notice`; admin `20261218100000_config_draft` + `20261220100000_store_submission` (`bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`). 94h4 has no migration; a 94h5 admin migration joins this list if it is in the PR.
4. After the merge: the live checks under step 94g4 (Vercel status on the merge, `/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` after 06:00 UTC, `/control`, `/takedowns`, `/releases`, `/notice`, and now `/security`'s two tables and `/links` on joudy.lablo.net if set up), plus lablo.net's home in `?lang=ar` with no banner. Tick 94g4.

## Then: 94h5 Settings (the last 94h part)
- `<wt>/RELAY.md`: grep `94h5. Settings`; its line names `apps/admin/src/server/env.ts` 29-50 (`ADMIN_ENV` 29-37, `ALERT_ENV`, `SEAL_ENV`, `FORBIDDEN_ENV`), the switches (`LABLO_WEB_PRICES`/price book, `LABLO_STORE_TIZEN`/`WEBOS`), and the time zone / week start (`cairo-day.ts` `CAIRO_ZONE` 12, `weekOf` 57-60, about 23 call sites in `apps/web/admin/*.ts`). It is big: split it first into 94h5a (the read-only page: secrets present by name, switches, what the site's env can't show) and 94h5b (the time-zone and week-start setting, an admin-database row with its migration, then the call sites); write the split into the plan and commit.
- Templates: read-only page = 94h4's (`server/security-log.ts` + `DeskTable` in `app/security/page.tsx`, words in `ui/words.ts`); an admin-db table with grants = 94h2's migration `20261220100000_store_submission` and its `database.admin.test.ts` pins; a write = 94h3's (`notice-input.ts` pure + `site-notice.ts` `audited` + `guardedAction('write', …)` in `actions.ts`; pins `guarded-exports.test.ts` POLICIES + page list, `actions.admin.test.ts` count **68**). Walk test at the end of `apps/admin/e2e/walk.spec.ts` (TOTP sign-in; next screenshot `36-…`); mutation script `artifacts/547-tools/mutate.py`.

## Open items for Omar (unchanged from leg 543's list)
Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; the UX pass's 9 questions; native reviews. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700.

## Gotchas found this leg
- `relay_archive.py` moves no steps now (no finished phase to move): it moved 3 progress rows and RELAY.md stays about 1.2 MB. Running it again gains nothing until a phase is fully ticked.
- The progress log's last rows are out of order (546 sits above 545): add a new row after the last line of the table (after 547's).
