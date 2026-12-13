# Lablo IPTV: relay leg 546 opening prompt (written 2026-12-13 by leg 545)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `3e4515f9` (94h2, pushed) → `b34d015e` (secrets allow-list, 94h1) → `8eab07b2` → `39b625b6` (94h1) → … → `ada1948a` (PR #33's merge = `origin/main`).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## First: PR C (step 94g4's note in `<wt>/RELAY.md`, grep `94g4. Takedown`)
1. **Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily deploy limit). If earlier, build the next 94h part and commit it when green (it rides in PR C too).
2. PR C = everything after `ada1948a`: 94g1-94g4, 94h1, **94h2**, any later green 94h part, docs. All local checks green as of `3e4515f9`. Open it the project's way (secrets scan, range form `origin/main..HEAD`; flip public alone; `gh pr create`, the text lists 94h1 and 94h2; `relay.py pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
3. Before the merge, **four** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload` + `20261219100000_takedown`; admin `20261218100000_config_draft` + **`20261220100000_store_submission`** (`bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`).
4. After the merge: the live checks listed under step 94g4 (Vercel status on the merge, `/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` after 06:00 UTC, `/control`, `/takedowns` and `/releases` on joudy.lablo.net if set up). Tick 94g4.

## Then: 94h3-94h5
- `<wt>/RELAY.md`: grep `94h split in five`; 94h1 and 94h2 are ticked. Next is **94h3, the website notice banner** (its line names the files and ranges: `SiteNotice` in the **main** database with `reverse.sql` and `lablo_admin` grants, a reader copying `price-book.ts`'s cache, `SiteHeader.tsx`, a panel page). It touches `apps/web`, so `verify:web` this time.
- Templates from 94h2: an admin-side write = a pure input module the client form may import (`apps/admin/src/server/release-status.ts`) + a server module with `audited(...)` (`releases.ts`) + `guardedAction('write', …)` in `actions.ts`; pins to move: `guarded-exports.test.ts` POLICIES + page list, `actions.admin.test.ts` count (66 now), `database.*.test.ts` tables and grants; a walk test at the end of `apps/admin/e2e/walk.spec.ts` (TOTP sign-in, next screenshot `33-…`); mutation script `artifacts/545-tools/mutate.py`.

## Open items for Omar (unchanged from leg 543's list)
Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; the UX pass's 9 questions; native reviews. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700.

## Gotchas found this leg
- A `'use client'` form must import values only from a pure module: a server module that imports `@lablo/web/admin` would pull Prisma into the client bundle (hence `release-status.ts` beside `releases.ts`).
- In admin DB tests, read `DateTime` columns through Prisma, not a raw `pg` query: node-pg reads `timestamp without time zone` in the PC's zone (Cairo), so `new Date(START)` won't match.
