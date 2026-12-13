# Lablo IPTV: relay leg 547 opening prompt (written 2026-12-13 by leg 546)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `ae28f2f5` (94h3, pushed) → `4eaf35d5` → `3e4515f9` (94h2) → … → `ada1948a` (PR #33's merge = `origin/main`).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## First: PR C (step 94g4's note in `<wt>/RELAY.md`, grep `94g4. Takedown`)
1. **Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily deploy limit). If earlier, build the next 94h part and commit it when green (it rides in PR C too).
2. PR C = everything after `ada1948a`: 94g1-94g4, 94h1, 94h2, **94h3**, any later green 94h part, docs. All local checks green as of `ae28f2f5`. Open it the project's way (secrets scan, range form `origin/main..HEAD`; flip public alone; `gh pr create`, the text lists 94h1-94h3; `relay.py pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
3. Before the merge, **five** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload` + `20261219100000_takedown` + **`20261221100000_site_notice`**; admin `20261218100000_config_draft` + `20261220100000_store_submission` (`bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`). `site_notice` needs no extension (the EXCLUDE is on a range only).
4. After the merge: the live checks listed under step 94g4 (Vercel status on the merge, `/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` after 06:00 UTC, `/control`, `/takedowns`, `/releases`, `/notice` on joudy.lablo.net if set up), plus lablo.net's home in `?lang=ar` with no banner (no notice set). Tick 94g4.

## Then: 94h4-94h5
- `<wt>/RELAY.md`: grep `94h split in five`; 94h1-94h3 are ticked. Next is **94h4, security page sessions + login history, and `/links`** (its line names `security/page.tsx` 13-43, `AdminSession` 64-75, the audit actions and where they are written). Admin-only: `verify:admin`, no `verify:web`.
- Templates: 94h3's panel write = pure module (`apps/admin/src/server/notice-input.ts`) + server module (`site-notice.ts`, `audited`) + `guardedAction('write', …)` in `actions.ts`; pins: `guarded-exports.test.ts` POLICIES + page list, `actions.admin.test.ts` count (**68** now); walk test at the end of `apps/admin/e2e/walk.spec.ts` (TOTP sign-in; next screenshot `34-…`); mutation script `artifacts/546-tools/mutate.py`.

## Open items for Omar (unchanged from leg 543's list)
Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; the UX pass's 9 questions; native reviews. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700.

## Gotchas found this leg
- The site's page components are rendered by `renderToStaticMarkup` in unit tests, so no async component inside them: a route reads the data (`await siteNotice(lang)`) and passes it down as a prop.
- e2e:web state that shows on every page (the notice) goes on the price book's server (`E2E_BOOK_PORT`, database `lablo_e2e_book`), so the first server's specs never see it; its cache means a spec waits up to a minute (`toPass` with `CACHE_MS + 15 s`).
