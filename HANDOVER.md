# Lablo IPTV: relay leg 573 opening prompt (written 2026-12-14 by leg 572)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `20f6e686` (96h2 built and parked) → `e841f5c8` (leg 571's handover) → `7e5fe915` → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96g` each over the one before, the cumulative `96ab` … `96abcdefg`, **`96h.patch` (33 files over `96abcdefg.patch`: 96h1 + 96h2, 96h is whole)** and **`96abcdefgh.patch` (all, 280 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/572/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits (the Samsung lives on Omar's phone hotspot). Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): split 96i, build its first part over 96abcdefgh
- `git -C <wt> apply` the run folder's `96abcdefgh.patch` first (it applied clean on HEAD at leg 572).
- RELAY: `grep -n "96i\. " <wt>/RELAY.md` (about line 1335): "The tip system and What's new" (L2, L8), `[waits for Omar: tips per TV or per profile (question 7)]`: build "per TV" if still unanswered (check `omar-checklist.md` §2 first). Spec: `grep -n "^### L2\|^### L8" <wt>/docs/design/ux-pass.md`, read those two sections only.
- Split 96i into parts in RELAY first (as 96h was: notes under the step), then build part 1. L2 must count the trial's warning as the start's one tip ("one tip per start", ux-pass T2's cons): the warning is `apps/tv/src/licence/licence-warn.ts` (`startTrialWarn`, alert id `trial-ends`).
- main.js is at **473.2 KB of 500 KB** (tizen) after 96h2: read the `build:tv` budget lines; anything big belongs in a lazy file.
- Park 96i as its own `96i.patch` over `96abcdefgh.patch` plus a cumulative `96abcdefghi.patch`: copy `<wt>/artifacts/572/park.sh` to `artifacts/<leg>/`, change F's patch to `96abcdefgh.patch` and the names to `96i` / `96abcdefghi`, run it with `OUT=<your job tmp>/park`, copy both to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new cumulative patch.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, 96g (96g5 may follow after its merge), 96h, then 96i. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must:** run the e2e:web specs 96g1/96g2 touched (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`, `backup-logins`: not run locally), run 96g2's mutants (listed under 96g2 in RELAY), and `verify:web` (96g4 moved `MARK` into `@lablo/protocol/mark`; `build:web` not run locally). **96h's PR:** the engines CI job checks the header (96h1 changed `header-slot.ts`; `verify:engines` not run locally), and e2e:web runs `backup-api.spec.ts` (96h2 added `trialWarned` to `placesFor` and the restore checks; not run locally).
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile).
- Native reviews (step 46): `done.pinNote`, `done.setPin` (96g1); `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` (96g2); `loading.guideCount`, `loading.slow` (96g3); `licence.chip`, `licence.chipPass` (96h1); **`trialWarn.title`, `trialWarn.body`, `trialWarn.buy`, `trialWarn.later` (96h2)** in ar/fr/es.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 572's notes
- 96h2 follows the spec's "first view of a start": a fresh start whose kept token reads more days, then a check at ≤ 7 days, shows no card until the app shows again (memory `iptv-ui-test-gotchas.md`, leg 572). A new e2e that starts a TV in a trial's last week gets the card over the live screen and must answer it (BACK = Later).
- `if (!kids)` around `startTrialWarn` in `main.tsx` has no kids-viewer e2e (noted in RELAY under 96h2).
