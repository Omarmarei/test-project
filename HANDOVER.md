# Lablo IPTV: relay leg 564 opening prompt (written 2026-12-14 by leg 563)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `bdd28bc9` (leg 563: 96e built and parked) → `a9c289fa` (leg 562's handover) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a.patch`, `96b.patch` (over 96a), `96ab.patch`, `96c.patch` (over 96ab), `96abc.patch`, `96d.patch` (over 96abc), `96abcd.patch`, `96e.patch` (over 96abcd, 43 files), `96abcde.patch` (all five, 204 files). Copies of the last two plus `park.sh` and `mutants.py` in `<wt>/artifacts/563/` (change park.sh's OUT to your job's tmp; for 96f, make tree A = `96abcde.patch` and the output `96f.patch` / `96abcdef.patch`).
- **96a-96e are all built and green**; each stays unticked until its own PR merges (each RELAY step has a "**Next:**" line with its commit message).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): start 96f over 96abcde
- RELAY line 1299 (`grep -n "96f\. " <wt>/RELAY.md`); spec `<wt>/docs/design/ux-pass.md`: the build-order row (line 41), open questions 2 and 3 (lines 71-72), the shared walk helper note (101), S1-S4 (lines 103-146), the leg-size note (946) and S3's note (954). Spec estimate: ~140k tokens, one leg. Split it into parts in RELAY first if it won't fit.
- Questions 2 (S4: password in plain text at first start) and 3 (S3: Rename in Settings › Sources) are unanswered unless omar-checklist §2 says otherwise: build the recommended options, (a) for both.
- `git -C <wt> apply` the run folder's `96abcde.patch` first. The walk churn (`e2e/onboard.ts`, ~12 specs, 3 engines walks) means `pnpm verify:engines --self-test` runs locally (Docker).
- A partial is fine: park what is green and write "done / left, in order" under the step.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then one PR each, in order, from the parked patches (each: `git apply`, re-run lint, typecheck, `pnpm test`, `build:tv` on the new main, commit with the message under its RELAY step's "**Next:**", PR, engines job runs): 96a, 96b, 96c, 96d, 96e. If a patch no longer applies on the new main, `git apply --3way` (it stages: memory "git mv stages the rename"). 96e's PR changes `apps/web` (lablo.net deploys on merge: live-check the phone page's check form with the file option).
- If A's 96f work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (question 6 decided 96e's proof: built as "send the file again"; 2 and 3 decide 96f); native reviews (96c's Arabic in RELAY row 556, 96d's in rows 557-558, 96e's ar/fr/es words under the step: legs 560-562).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 563's notes
- 96e's checks: `build:tv`, `test:web` 797, `build:web`, e2e:web `phone`/`phone-file`/`sync-tvs-api`/`pairing-api` 34/34, `test:relay` 21/21, whole `pnpm test` 604 files / 21,735; six shots looked at; mutants 7/7 (M5 survived first; one new case in `apps/web/test/phone-code-form.test.ts`).
- e2e:web specs run one by one with `pnpm exec playwright test -c playwright.web.config.ts <spec names>` after `pnpm build:web` (it serves `next start`). Docker's web DB and stand-ins were already up.
- The phone unit tests (`apps/web/test/phone-*.test.ts`) run under the root `pnpm test`, not `test:web` (that one only takes `*.web.test.ts`).
