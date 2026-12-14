# Lablo IPTV: relay leg 569 opening prompt (written 2026-12-14 by leg 568)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `6f175b6c` (leg 568: 96g2 built and parked) → `4d98d3a7` (leg 567's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96f` each over the one before, the cumulative `96ab` … `96abcdef`, **`96g.patch` (37 files over `96abcdef.patch`: 96g1 + 96g2)** and **`96abcdefg.patch` (all, 250 files)**. Copies plus `park.sh` in `<wt>/artifacts/568/` (gitignored); `mutants.py` in `artifacts/567/`.
- 96a-96f built and green; 96g has 96g1 and 96g2 of five parts. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96g3 over 96abcdefg
- `git -C <wt> apply` the run folder's `96abcdefg.patch` first (it applies clean on HEAD).
- RELAY: `grep -n "96g3\. " <wt>/RELAY.md` (the 96g split is under the 96g line, about 1313-1326). Spec: `<wt>/docs/design/ux-pass.md` S9 at line 202 (an indeterminate `ProgressBar value={null}`, `loading.guideCount` with the guide's `kept`, `loading.slow`; onboarding, pair and Settings' add screens). Then 96g4 = S7 (line 184, the biggest: every onboarding look, text-fit and engines shot changes), 96g5 = the Samsung smoke `[needs TV]`.
- S9 places on the tree now: the bars are `OnboardingApp.tsx` `LoadingScreen` (`fraction ?? 0`), `pairing/PairPage.tsx` `Message` loading branch, `settings/SourceDialogs.tsx` `AddBody`'s last branch; `phaseText` in `onboarding/load-text.ts`; `packages/ui/src/components/ProgressBar.tsx`; the guide phase's progress in `onboarding/engine-loader.ts` (about :311-320).
- Re-park after each part: `OUT=<your job tmp>/park bash <wt>/artifacts/568/park.sh` (F = HEAD + `96abcdef.patch`, G = the tree; it writes `96g.patch` and `96abcdefg.patch` and checks both rebuild G). Copy both to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new `96abcdefg.patch` to clean the tree.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, then 96g once whole. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must:** run the e2e:web specs 96g1/96g2 touched (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`, `backup-logins`: not run locally), and run 96g2's mutants (listed under 96g2 in RELAY: `failedLead` → 0, `retryFirst` without `storage`, `isNamed` → true, `addLead` failed → 0, `pairLead` failed → last).
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- Native reviews (step 46): `done.pinNote`, `done.setPin` (96g1), and now `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` (96g2) in ar/fr/es.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 568's notes
- `SourceDraft.named?` is optional on purpose: only `false` means "no name typed or sent" (`isNamed` in `onboarding/form.ts`); absent reads as named, so stored sources' drafts and the many hand-built test drafts need no field. A test that `toEqual`s a draft from `checkForm`/`pairDraft` must include `named`.
- Settings' failed view: the title is now the page's h1 (`source-add-title`, `addTitle` in `SourceDialogs.tsx`), and `source-add-failed` holds only the error (beyond the spec; it used to run "Couldn't add X The provider…" together).
- Every failed screen keeps "Edit details"/"Show a new code" at index 0 and "Try again" at 1; only the focus and the primary move (`failedLead`). A phone file's failure has one button, so its lead is 0.
