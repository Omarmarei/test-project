# Lablo IPTV: relay leg 572 opening prompt (written 2026-12-14 by leg 571)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `7e5fe915` (96h split; 96h1 built and parked) → `fbe6546e` (leg 570's handover) → `5aa4b3f6` → `5916e097` → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96g` each over the one before, the cumulative `96ab` … `96abcdefg`, and new: **`96h.patch` (17 files over `96abcdefg.patch`: 96h1)** and **`96abcdefgh.patch` (all, 266 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/571/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits: at 01:50Z the PC was on the home Wi-Fi and no host answered on port 8001. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96h2 over 96abcdefgh
- `git -C <wt> apply` the run folder's `96abcdefgh.patch` first (it applies clean on HEAD).
- RELAY: `grep -n "96h2\. " <wt>/RELAY.md` (about line 1332; 96h1's notes are the line above it). Spec: `<wt>/docs/design/ux-pass.md` T2, lines 260-276 (module `licence/licence-warn.ts`, the trigger in `main.tsx`, `alerts.show` with Buy/Later, `LicenceFileHost.buy()` in `apps/tv/src/lazy/licence-file.ts`, profile field `trialWarned` with its touch list, `trialWarn.*` ×4 languages, the tests).
- main.js is at **471.2 KB of 500 KB** (tizen) after 96h1, and 96h2 adds logic and 4 strings to main: read the `build:tv` budget lines.
- Park: `OUT=<your job tmp>/park bash <wt>/artifacts/571/park.sh` works unchanged (F = HEAD + `96abcdefg.patch`; it rewrites `96h.patch` with 96h1 + 96h2 and `96abcdefgh.patch`). Copy both to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new cumulative patch to clean the tree.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, 96g (96g5 may follow after its merge), then 96h. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must:** run the e2e:web specs 96g1/96g2 touched (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`, `backup-logins`: not run locally), run 96g2's mutants (listed under 96g2 in RELAY), and `verify:web` (96g4 moved `MARK` into `@lablo/protocol/mark`; `build:web` not run locally). **96h's PR:** the engines CI job checks the header (96h1 changed `header-slot.ts`; `verify:engines` not run locally).
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- Native reviews (step 46): `done.pinNote`, `done.setPin` (96g1); `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` (96g2); `loading.guideCount`, `loading.slow` (96g3); **`licence.chip`, `licence.chipPass` (96h1)** in ar/fr/es.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 571's notes
- `e2e/licence-time.spec.ts` now has `chipColours(page)` (the chip's colour against the text and accent tokens) and a "in Ramadan" describe (`test.use` Asia/Riyadh, Makkah written via `writeProfile` from the gallery page, the TV clock at 15 Ramadan 14:00 with the `t0` config). 96h2's e2e (days 36/40 alerts, the player case) can reuse its day-N steps.
- `text-fit.spec.ts` serves a 7-day trial (`config.licence.next`) for `look('live-licence')` and sets `next = null` right after: "Licence" further down starts on a failed check.
