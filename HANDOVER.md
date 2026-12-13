# Lablo IPTV: relay leg 549 opening prompt (written 2026-12-13 by leg 548)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `844772da` (docs) → `a0dcbdaa` (Vercel main only, **pushed**) → `0c0b0b18` (94h5a) → `cd79e439` (94h5 split) → `e13e2c0a` … → `ada1948a` (PR #33's merge = `origin/main`).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## First: check Vercel builds only main (Omar's yes, 2026-12-13)
`gh api repos/Omarmarei/test-project/commits/a0dcbdaa/status --jq '.statuses[]|.context+" "+.description'`: expect no `Vercel – lablo`/`lablo-admin` status (none after 2 min at leg 548; earlier pushes got one in seconds). If one shows a build, follow `<wt>/RELAY.md` 94g4's item (4) (grep `Vercel builds only`).

## Then: PR C (step 94g4's note in `<wt>/RELAY.md`, grep `94g4. Takedown`)
1. **Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily limit). If earlier, build 94h5b (below) and commit it when green (it rides in PR C).
2. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5a (94h5b if green), the Vercel main-only setting, docs. All local checks green as of `0c0b0b18`. Open it the project's way (secrets scan `origin/main..HEAD`; flip public alone; `gh pr create`, text lists the parts and the Vercel change). **Check count:** with no Vercel previews a PR lists 2 fewer checks, so count them once all are listed (`gh pr checks <N>`) and arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`; fix CLAUDE.md's "--min-checks 20" line (and 23) in the PR.
3. Before the merge, **five** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload` + `20261219100000_takedown` + `20261221100000_site_notice`; admin `20261218100000_config_draft` + `20261220100000_store_submission` (`bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`). A 94h5b admin migration joins this list if it is in the PR.
4. After the merge: both projects deploy (Vercel status on the merge commit); the live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` after 06:00 UTC, `/control`, `/takedowns`, `/releases`, `/notice`, `/security`, `/links`, `/settings` on joudy.lablo.net if set up: the website's names say "Not noted yet" until the first 06:00 UTC run after the deploy, then the table), lablo.net's home in `?lang=ar` with no banner. Tick 94g4. A branch push after that should show no Vercel build.

## Then: 94h5b (time zone and week start setting)
- `<wt>/RELAY.md`: grep `94h5b. Time zone`. Admin-database `AdminSetting` row (migration with grants and reverse.sql like 94h2's `20261220100000_store_submission`; `database.admin.test.ts` pins), a guarded write on `/settings` (94h3's pattern: pure input file, `audited`, `guardedAction('write', …)` in `actions.ts`; `guarded-exports.test.ts` POLICIES, `actions.admin.test.ts` count **68**), and the panel's live reads take it: `apps/web/src/server/cairo-day.ts` (`CAIRO_ZONE` 12, `weekOf` 57-60) and its ~23 call sites in `apps/web/admin/*.ts`. `DailyStat` days stay Cairo days (the site's cron writes them). Probably split it (setting + page first; the call sites second).
- 94h5a's files to extend: `apps/admin/src/server/settings.ts` (`settingsView` has `zone`), `apps/admin/src/app/settings/page.tsx` ("Time zone and week" section, `words.settings.zone`/`zoneStats`), `apps/admin/test/settings*.test.ts`. Walk test at the end of `apps/admin/e2e/walk.spec.ts` (TOTP sign-in; next screenshot `37-…`); mutation script template `artifacts/548-tools/mutate.py`.

## Open items for Omar (unchanged)
Vercel's daily limit (main-only now; his other projects share the account's 100/day); `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; the UX pass's 9 questions; native reviews. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700.

## Gotchas found this leg
- The walk's daily `JobRun` row (inserted by the home test, ~line 960) lasts to the end of the walk: a later test can add to its counts with `"counts" || '{…}'::jsonb` and take it back with `"counts" - 'key'`.
- `ui/format.ts` `when()` takes a `Date`, not a number.
- A new `DailyCounts` field: `daily.web.test.ts`'s `counts()` helper strict-equals every field, and its `dailyDeps` pins `env: {}`, so the test process's own env never leaks in.
