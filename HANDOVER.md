# Lablo IPTV: relay leg 574 opening prompt (written 2026-12-14 by leg 573)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `164a9476` (96i split; 96i1 built and parked) → `d78c01b4` (leg 572's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96h` each over the one before, the cumulative `96ab` … `96abcdefgh`, **`96i.patch` (16 files over `96abcdefgh.patch`: 96i1)** and **`96abcdefghi.patch` (all, 284 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/573/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits (the Samsung lives on Omar's phone hotspot). Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): build 96i2 over 96abcdefghi
- `git -C <wt> apply` the run folder's `96abcdefghi.patch` first (it applied clean on HEAD at leg 573).
- RELAY: `grep -n "96i2\. " <wt>/RELAY.md` (about line 1339) and read 96i2's line plus its "From 96i1 (leg 573)" note under it (how to use the `tips` budget in `showLive`, and the two wires the e2e must pin: main's `mark` and the trial card's `claim`). Spec: `grep -n "^### L2" <wt>/docs/design/ux-pass.md` (about line 608), read L2 only (32 lines).
- 96i2 = the lazy `tips.js` (`APP_LAZY` in `tools/build/src/lazy-files.ts` + its test), `en-tips.ts` + ar/fr/es, the offer card on the alert host (Show me / Not now, low priority; `tips.painted(id)` once `alerts.shown` holds the card; `tips.release(id)` on a failed load or a close before it painted), `Settings.openItem(item)` in `settings/settings-state.ts` (generalises `openSources()`/`openGuides()`), tip `follow-after-reminder` → My teams, e2e `tips.spec.ts` (new: add it to `.github/scripts/e2e-parts.mjs`, the part with the least time). Use an Explore agent for where "Reminder set" fires and how the en-settings lazy words are added (`addEnglish`), and read only the lines it names.
- main.js is at **474.3 KB of 500 KB** (tizen) after 96i1: words, card specs and the strip belong in tips.js.
- Re-park 96i (now 96i1 + 96i2) with `<wt>/artifacts/573/park.sh` copied to `artifacts/<leg>/` (it already reads F from `96abcdefgh.patch` and writes `96i` / `96abcdefghi`): run it with `OUT=<your job tmp>/park`, copy both patches to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new cumulative patch.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, 96g (96g5 may follow after its merge), 96h, then 96i. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must:** run the e2e:web specs 96g1/96g2 touched (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`, `backup-logins`: not run locally), run 96g2's mutants (listed under 96g2 in RELAY), and `verify:web` (96g4 moved `MARK` into `@lablo/protocol/mark`; `build:web` not run locally). **96h's PR:** the engines CI job checks the header (96h1 changed `header-slot.ts`; `verify:engines` not run locally), and e2e:web runs `backup-api.spec.ts` (96h2 added `trialWarned`; not run locally). **96i's PR:** e2e:web runs `backup-api.spec.ts` again (96i1 added `tipsShown` to `placesFor` and the restore checks; not run locally).
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV", one household list).
- Native reviews (step 46): `done.pinNote`, `done.setPin` (96g1); `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` (96g2); `loading.guideCount`, `loading.slow` (96g3); `licence.chip`, `licence.chipPass` (96h1); `trialWarn.title`, `trialWarn.body`, `trialWarn.buy`, `trialWarn.later` (96h2) in ar/fr/es.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 573's notes
- The budget's rules are in `apps/tv/src/tips/tip-budget.ts`'s module comment: `offer` refuses until the profile's list is read (one profile read at each adult start), and a kids viewer's list is never read, so a kids start is offered nothing.
- A `claim` never refuses, so "What's new" (96i5) must ask the budget only after the trial warning's first look settled, or both show in one start (noted under 96i5 in RELAY).
