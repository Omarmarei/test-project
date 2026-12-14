# Lablo IPTV: relay leg 570 opening prompt (written 2026-12-14 by leg 569)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `4ceb3f9a` (leg 569: 96g3 built and parked) → `b8159585` (leg 568's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96f` each over the one before, the cumulative `96ab` … `96abcdef`, **`96g.patch` (46 files over `96abcdef.patch`: 96g1 + 96g2 + 96g3)** and **`96abcdefg.patch` (all, 256 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/569/` (gitignored).
- 96a-96f built and green; 96g has 96g1, 96g2 and 96g3 of five parts. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96g4 over 96abcdefg
- `git -C <wt> apply` the run folder's `96abcdefg.patch` first (it applies clean on HEAD).
- RELAY: `grep -n "96g4\. " <wt>/RELAY.md` (about line 1324). Spec: `<wt>/docs/design/ux-pass.md` S7 at line 184: `packages/protocol/src/mark.ts` (web's `mark-shapes.ts` imports it), the mark + "Lablo" on the language screen, `StepDots` (5) on every onboarding screen. Every `checkScreen` look, text-fit and engines shot changes, so it is the biggest part: split it first if it won't fit one leg. 96g5 = the Samsung smoke `[needs TV]`.
- Re-park after each part: `OUT=<your job tmp>/park bash <wt>/artifacts/569/park.sh` (F = HEAD + `96abcdef.patch`, G = the tree; it writes `96g.patch` and `96abcdefg.patch` and checks both rebuild G). Copy both to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new `96abcdefg.patch` to clean the tree.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, then 96g once whole. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must:** run the e2e:web specs 96g1/96g2 touched (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`, `backup-logins`: not run locally), and run 96g2's mutants (listed under 96g2 in RELAY: `failedLead` → 0, `retryFirst` without `storage`, `isNamed` → true, `addLead` failed → 0, `pairLead` failed → last). 96g3's mutants ran (8/8).
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- Native reviews (step 46): `done.pinNote`, `done.setPin` (96g1); `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` (96g2); and now `loading.guideCount`, `loading.slow` (96g3) in ar/fr/es.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 569's notes
- 96g3 added `e2e/load-looks.ts` (`recordLoad`/`loadSeen`, used by onboarding, sources-manage and pairing specs); onboarding.spec's mock now runs on the real clock (`mock({ now: () => Date.now() })`) so the guide phase keeps programmes. If 96g4 changes the onboarding walk, keep `recordLoad(page, ONBOARDING_LOAD)` right before the OK that starts the load.
- `LoadProgress.kept` is optional on purpose (guide phase only), as `SourceDraft.named` is: old fixtures need no field.
- Settings' programme count has no test (its walk's guide is the first source's, not re-read); noted in RELAY under 96g3.
