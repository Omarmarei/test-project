# Lablo IPTV: relay leg 560 opening prompt (written 2026-12-13 by leg 559)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `1e58b7e4` (leg 559's 96d note) → `2137bacd` (leg 558's handover) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a.patch`, `96b.patch` (over 96a), `96ab.patch`, `96c.patch` (over 96ab), `96abc.patch`, **`96d.patch` (over 96abc, 61 files, finished)** and **`96abcd.patch` (all four, 171 files)**; copies of the last two in `<wt>/artifacts/559/` with `park.sh` and `mutants.py`. None touches PR C's files.
- 96a-96d are all built and green; each stays unticked until its own PR merges (its RELAY "**Next:**" line has the commit message).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96e, parked over 96abcd
- RELAY line 1285: `96e. A PIN without retyping the login` (F3). Spec: `<wt>/docs/design/ux-pass.md` lines 890-902 (the "Today" paths, the change, the tests that must fail on today's code). Question 6 is unanswered, so build (a): "send the same file again from your phone" (`fileMatches` in the query worker, 20 sampled stream addresses, the phone page's check purpose offers "Send the file"), plus "Use your phone" first in check mode, the new hint words, and the Viewers "Set as kids" gap.
- It is the PIN's safety check: write every path that sets a PIN into the step first (spec line 893 lists six) and test each one. It touches `apps/web/src/phone/*` and `packages/protocol`, so `verify:web` and `test:relay` belong to its checks.
- settings.js is 178.7 of 200 KB (89%) with 96abcd: 96e adds to `pin-check.ts`/`source-login.ts`/`ParentalPage.tsx` (settings.js); if the budget fails, move code out (memory "Lazy files: shared modules").
- Work over 96abcd: `git -C <wt> apply` the run folder's `96abcd.patch`, build 96e, then park: copy `<wt>/artifacts/559/park.sh` to your job's tmp, change it to build `96e.patch` over `96abcd.patch` (tree A = HEAD + 96abcd) and `96abcde.patch`, set `OUT`, check tree A against the parked 96abcd, copy both to the run folder and `artifacts/<leg>/`, `git apply -R`, commit only RELAY.md.
- A partial 96e is fine: park what is green, write "done / left, in order" under the step.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then one PR each, in order, from the parked patches (each: `git apply`, re-run lint, typecheck, `pnpm test`, `build:tv` on the new main, commit with the message under its RELAY step's "**Next:**", PR, engines job runs): 96a, then 96b, then 96c, then 96d, then 96e once finished. If a patch no longer applies on the new main, `git apply --3way` (it stages: memory "git mv stages the rename").

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (question 6 decides 96e's proof); native reviews (96c's Arabic in RELAY row 556, 96d's in rows 557 and 558).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 559's notes
- The e2e:web specs need `pnpm build:web` first (`next start`); Docker's web DB and stand-ins were already up. 18 specs, 73 tests, 5.2 min.
- A fit check like `settingsVisible` needs a case at the exact boundary count: M3 survived until a list with four headings in six rows was added.
