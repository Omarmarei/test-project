# Lablo IPTV: relay leg 553 opening prompt (written 2026-12-13 by leg 552)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `924a993e` (plan archive, leg 552) → `9c496808` → `f5c81d36` → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.
- **RELAY.md is now 278 KB** (leg 552): finished parts of open steps are one-line stubs pointing to `docs/relay-archive/step-<N>-finished-parts.md` (94g1-94h5b's text is in `step-94-finished-parts.md`). Grep, don't use old line numbers.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): build 96b, parked
- 96b = V1 + W10, "One focus look" (RELAY: grep `96b. \*\*One focus`). Spec `<wt>/docs/design/ux-pass.md`: rules 10-21, V1 = 531-555, W10 = 522-529, group note 982, question 6's default (memory ring dropped everywhere) 90. Size M: tokens, about 15 component and app CSS files, `player-state.ts`, `settings/about-page.ts`, `test/ui-tokens.test.ts`, the e2e colour pins, `verify:engines --self-test` locally.
- Build it on today's tree **without 96a**: none of 96a.patch's 46 files is one of 96b's (checked by leg 552), and V1 is CSS in app.css, outside the budgets. Don't commit (PR C goes first, then 96a's own PR). Park it like 96a: `git diff` with the new files added `-N` → `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/96b.patch` + a copy in `<wt>/artifacts/<leg>/`, `git apply --check` it with 96a.patch applied on top, then leave the tree clean. Write what is done under 96b in RELAY (commit that docs line only).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs (the plan archive included). All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD` (leg 552's archive commit passed it alone); flip public alone; push; `gh pr create` (its text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), then arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, then a schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs (`_id`, `_zone`, `_weekStart`), `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit). Live checks under 94g4: `/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC; on joudy.lablo.net if set up: `/control`, `/takedowns`, `/releases`, `/notice`, `/security`, `/links`, `/settings` ("Cairo days … Sunday to Saturday" and the zone form; the website's names say "Not noted yet" until the first 06:00 UTC run); lablo.net's home in `?lang=ar`, no banner. Then tick 94g4, 94h (the optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then 96a: bring the worktree up to date, `git -C <wt> apply C:/Users/Omarm/.claude/relay/iptv-20261101-214120/96a.patch` (copy `<wt>/artifacts/551/96a.patch`; still applies on `924a993e`). Run `pnpm test`, lint, typecheck and `build:tv` again on the new main, commit `feat(tv): onboarding.js and prayer.js out of main.js (step 96a)`, open its own PR (engines job runs). Tick 96a once merged; then 96b from its patch.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions; native reviews.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14): don't re-propose alternatives.

## Leg 552's notes
- `playwright test <files>` with any `*throttled.spec.ts` in the list runs the whole chromium project (about 16 min): leave throttled specs out, or use `--project=throttled --no-deps`.
