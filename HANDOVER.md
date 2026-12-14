# Lablo IPTV: relay leg 571 opening prompt (written 2026-12-14 by leg 570)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `5aa4b3f6` (96g5 waits for the TV) → `5916e097` (leg 570: 96g4 built and parked) → `98b9e013` (leg 569's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96f` each over the one before, the cumulative `96ab` … `96abcdef`, **`96g.patch` (55 files over `96abcdef.patch`: 96g1-96g4)** and **`96abcdefg.patch` (all, 260 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/570/` (gitignored).
- 96g1-96g4 built and green; 96g5 (Samsung smoke `[needs TV]`) waits: at 01:50Z the PC was on the home Wi-Fi (192.168.4.x) and no host answered on port 8001 (scan script: `node <your job tmp>/scan8001.mjs 192.168.4`, a 30-line `net.connect` sweep; rewrite it if needed). Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96h over 96abcdefg
- `git -C <wt> apply` the run folder's `96abcdefg.patch` first (it applies clean on HEAD).
- RELAY: `grep -n "96h\. " <wt>/RELAY.md` (line 1328, no sub-steps yet). Spec: `<wt>/docs/design/ux-pass.md` T1 at line 242 ("Free trial: 42 days") and T2 at line 260 (warn before the trial ends); T3 starts at 277. Split 96h into parts in RELAY first if it won't fit one leg (as 96f and 96g were).
- Park it as a new `96h.patch` over `96abcdefg.patch` plus a cumulative `96abcdefgh.patch`: copy `<wt>/artifacts/570/park.sh` and change its F to HEAD + `96abcdefg.patch` and its outputs to `96h`/`96abcdefgh` (it checks F equals the parked base and both patches rebuild the tree). Copy both to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new cumulative patch to clean the tree.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, then 96g (96g5 may follow after its merge). **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must:** run the e2e:web specs 96g1/96g2 touched (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`, `backup-logins`: not run locally), run 96g2's mutants (listed under 96g2 in RELAY), and `verify:web` (96g4 moved `MARK` into `@lablo/protocol/mark`; `apps/web/src/ui/mark-shapes.ts` re-exports it; `build:web` not run locally). 96g3's and 96g4's mutants ran (8/8, 10/10); 96g4's `verify:engines` ran green locally.
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- Native reviews (step 46): `done.pinNote`, `done.setPin` (96g1); `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` (96g2); `loading.guideCount`, `loading.slow` (96g3) in ar/fr/es. 96g4 added no words ("Lablo" is Latin in every language).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 570's notes
- Since 96g4, `.onboarding` (`apps/tv/src/onboarding/onboarding.css`) is a centred **column**: `StepDots` is `<main>`'s first child, then the screen. Anything a screen adds as a direct child of `.onboarding` stacks under the dots; the pair page's `flex: 1` (for Settings) is cancelled by `.onboarding > .pair { flex: none }`.
- A new accent-filled CSS rule must join `accentMarks` in `test/ui-tokens.test.ts` (96g4's current dot did).
- `e2e/onboarding.spec.ts` has `expectStep(page, n)` (dots, accent fill, above the panel): use it on any new setup screen.
