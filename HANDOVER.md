# Lablo IPTV: relay leg 585 opening prompt (written 2026-12-14 by leg 584)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `8e5f9aad` (96j5b parked) → `3d79d6af` (96j5a parked) → `7d811488` (leg 583's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96j` each over the one before, cumulative `96ab` … `96abcdefghij`. **96j = 96j1–96j4 + 96j5a + 96j5b now, green** (38 files; cumulative 337). Copies in `<wt>/artifacts/584/`; the park script is `<wt>/artifacts/580/park.sh` (`OUT=<job tmp>/park`; it checks both patches rebuild the tree). To leave the tree clean after parking: `git apply -R` the cumulative patch.
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **96j5c, the checks** (RELAY: `grep -n "96j5c" <wt>/RELAY.md`, about line 1371; read 96j5a's and 96j5b's "Done (leg 584)" notes just above it). `git -C <wt> apply` `96abcdefghij.patch` first. Then:
   - the whole chromium `pnpm e2e` (`pnpm exec playwright test --project=chromium`, log to a file): no spec should move, since the test copy shows the tour only with `?tour=on`; only 96b's known `live-preview-scale` ×2 may fail.
   - text-fit (`e2e/text-fit.spec.ts`): push the tour's cards as 96j4 pushed the Ramadan card (`pushAlert` with words built from the catalogs + `look('settings-welcome-…')` + `expectAnswer`): card 1 (3 buttons) and card 3 (2 buttons), fr/ar Larger text. Read text-fit.spec.ts ~180-200 and ~930-945 for the Ramadan pattern.
   - mutants: write the list first (memory `mutation-script-windows`; leg 583's `<wt>/artifacts/583/mutants.py` is the runner to copy). Candidates: `welcomeSteps`' prayer/follow swap, the `next` link dropped, `show(…, chained)` asking the budget again, the `next` answer reported, `tourOn` always true, the trigger ignoring `live.nav.top === live.home`, `tourPrayer` not noting `prayer-offer`.
   - re-park (96j = 96j1–96j5), tick 96j5 and 96j, progress-log row, commit RELAY.md only.
2. Then the next unticked 96 step after 96j (grep RELAY for `96k`).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, about line 1241)
Unchanged from leg 583's prompt: PR C = everything after `ada1948a`; secrets scan `origin/main..HEAD`; flip public alone, push, `gh pr create`; count the checks once listed; arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR. Before the merge, the six production migrations (main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`) with `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`, read-only pre-flight and a schema query after each (`AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row). After the merge: live checks under 94g4; tick 94g4, 94h, 94. Then one PR each from the parked patches, 96a … 96i, then 96j once whole (per-PR musts under each step in RELAY; 96j's: onboarding, text-fit, and `POST /v1/telemetry` with `prayer-offer`/`prayer-ramadan`/`welcome`/`other` answering `stored: 1`).
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged, plus 96j5's words)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: leg 583's list plus 96j5a's `welcome.title`, `welcome.phone`, `welcome.prayer`, `welcome.follow`, `welcome.viewers`, `tips.next`, `tips.skip`, `tips.done`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 584's notes
- The tour's seam is `?tour=on` (dev-screens' `tourOn`, store stand-in true), not a test hook: Omar's desktop check of the tour needs `pnpm dev` with `&tour=on`. Press-these-keys for 96j's PR: `/?locale=en-US&country=US&tour=on`, finish setup, OK on a channel, Back → "Welcome to Lablo (1 of 3)"; Right + OK → card 2 (My teams); Back ends it; Ctrl+R, play, Back → no card.
- The tour's buttons' ids are the usage answers: `['show','next','later']`, last `['show','ok']`; `next` is never reported.
- `tips.spec.ts` whole: 12 tests, about 30 s locally.
