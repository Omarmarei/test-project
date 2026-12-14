# Lablo IPTV: relay leg 568 opening prompt (written 2026-12-14 by leg 567)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `14b9a576` (leg 567: 96g split, 96g1 parked) → `6bc0eafe` (leg 566's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96f` each over the one before (as listed in leg 566's notes: `96b` over 96a, `96c` over 96ab, `96d` over 96abc, `96e` over 96abcd, `96f` over 96abcde), the cumulative `96ab` … `96abcdef`, and now **`96g.patch` (23 files, over `96abcdef.patch`: 96g1 only so far)** and **`96abcdefg.patch` (all, 242 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/567/`.
- 96a-96f built and green; 96g has 96g1 of five parts. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96g2 over 96abcdefg
- `git -C <wt> apply` the run folder's `96abcdefg.patch` first (it applies clean on HEAD; leg 567 reversed it with `git apply -R`).
- RELAY: `grep -n "96g2\. " <wt>/RELAY.md` (the 96g split sits under the 96g line, about 1313-1323). Spec: `<wt>/docs/design/ux-pass.md` S8 at line 193 (each section names its files and tests "that fail today"); then 96g3 = S9 (line 202), 96g4 = S7 (line 184, the biggest: every onboarding look, text-fit and engines shot changes), 96g5 = the Samsung smoke `[needs TV]`.
- S8 facts to recheck on the tree (96a-96f moved code): `error.auth` in `en.ts`; the failed screens' buttons `OnboardingApp.tsx` (search `loading.edit`), `settings/SourceDialogs.tsx` (`addActions('failed')` = edit, retry; the `variant` line marks `retry` primary), `pairing/PairPage.tsx` (`lead`, failed = new-code, retry-load); `onboarding/form.ts` (the draft's name; the host as the name when none typed); `onboarding/load-text.ts` for `retryFirst`.
- Re-park after each part: `OUT=<your job tmp>/park bash <wt>/artifacts/567/park.sh` (F = HEAD + `96abcdef.patch`, G = the tree; it writes `96g.patch` and `96abcdefg.patch` and checks both rebuild G). Copy both to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new `96abcdefg.patch` to clean the tree.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, then 96g once whole. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must run the e2e:web specs 96g1 touched** (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`: not run locally).
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- Native reviews (step 46), added this leg: `done.pinNote`, `done.setPin` in ar/fr/es (RELAY under 96g1; the Arabic "›" between Settings and Parental control shows unmirrored, as the older `licence.codeElsewhere` does).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 567's notes
- The done note and the PIN offer live on **three** done screens: onboarding's (`OnboardingApp.tsx` `DoneScreen`), Settings' phone add (`pairing/PairPage.tsx`, `pair-state.ts` `pairActions`) and Settings' typed add (`settings/SourceDialogs.tsx`, `source-add.ts` `addActions`). 96g1 changed all three ("Done"/"Start watching" first, "Set a PIN now" second). S8's error rule also spans all three failed screens.
- `SourceDialogs`' counts block was `data-testid="source-add-done"`, the same id as the Done button; it is `source-add-result` now (only `sources-manage.spec.ts` used it).
