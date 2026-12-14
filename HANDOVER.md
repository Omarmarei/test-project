# Lablo IPTV: relay leg 575 opening prompt (written 2026-12-14 by leg 574)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `6c52cf85` (96i2 built and parked) → `bcdc137a` (leg 573's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96h` each over the one before, the cumulative `96ab` … `96abcdefgh`, **`96i.patch` (36 files over `96abcdefgh.patch`: 96i1 + 96i2)** and **`96abcdefghi.patch` (all, 289 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/574/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits (the Samsung lives on Omar's phone hotspot). Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): build 96i3 over 96abcdefghi
- `git -C <wt> apply` the run folder's `96abcdefghi.patch` first (it applied clean on HEAD at leg 574).
- RELAY: `grep -n "96i3\. " <wt>/RELAY.md` (about line 1342) and read 96i3's line, plus 96i2's "Leg 574" note just above it (the host's API: `tipOffers.offer(id)` / `afterClose(screen, id)`, `CARDS` in `apps/tv/src/tips/tips.ts`, `Settings.openItem`). Spec: `grep -n "^### L2" <wt>/docs/design/ux-pass.md` (about line 608), "The first tips" bullet only.
- 96i3 = four more cards: `keyboard-phone` (second keyboard open → Phone remote, Settings item `remote`), `kids-after-pin` (first PIN set → `viewerList`), `sleep-after-still` (first "Still watching?" → Player › Sleep timer), `helper-after-remote` (first phone connection; also writes the `remote-used` mark L6 reads). Each = an id in `CARDS` (+ target), words in `en-tips.ts` and ar/fr/es (end of each catalog), a trigger in main through `tipOffers`. Ask an Explore agent where each moment fires (keyboard opens, first PIN set, "Still watching?", phone connection) and read only those lines. A tip that must open a Settings sub-page (Sleep timer) may need more than `openItem`.
- e2e: extend `e2e/tips.spec.ts` (already in part `e2e 1/4`). **Any spec whose flow now meets a new card must answer it** (memory `iptv-ui-test-gotchas.md`, "Alert cards in e2e"): grep e2e for each new moment.
- main.js is at **475.4 KB of 500 KB** (tizen) after 96i2: words and cards go in tips.js.
- Re-park with `<wt>/artifacts/574/park.sh` copied to `artifacts/<leg>/` (it reads F from `96abcdefgh.patch` and writes `96i` / `96abcdefghi`): `OUT=<your job tmp>/park`, copy both patches to the run folder and `artifacts/<leg>/`, then `git -C <wt> apply -R` the new cumulative patch. Mutants: copy `artifacts/574/mutants.py`, run with `PYTHONIOENCODING=utf-8`.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f, 96g (96g5 may follow after its merge), 96h, then 96i. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (noted under 96b in RELAY). **96g's PR must:** run the e2e:web specs 96g1/96g2 touched (`pairing-api`, `licence-no-trial-api`, `sync-tvs-api`, `backup-logins`: not run locally), run 96g2's mutants (listed under 96g2 in RELAY), and `verify:web` (96g4 moved `MARK` into `@lablo/protocol/mark`; `build:web` not run locally). **96h's PR:** the engines CI job checks the header (96h1 changed `header-slot.ts`; `verify:engines` not run locally), and e2e:web runs `backup-api.spec.ts` (96h2 added `trialWarned`; not run locally). **96i's PR:** e2e:web runs `backup-api.spec.ts` again (96i1 added `tipsShown`; not run locally); the whole `pnpm e2e` in CI covers 96i2's changes to `reminders.spec.ts` and `text-fit.spec.ts` (only en/ar/fr/es subsets ran locally).
- If A's work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV", one household list).
- Native reviews (step 46): `done.pinNote`, `done.setPin` (96g1); `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours` (96g2); `loading.guideCount`, `loading.slow` (96g3); `licence.chip`, `licence.chipPass` (96h1); `trialWarn.*` ×4 (96h2); `tips.showMe`, `tips.later`, `tips.follow.title`, `tips.follow.body` (96i2) in ar/fr/es.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 574's notes
- A reminder added over "My teams" offers no tip (main gives My teams its own `followsReminders`); not pinned by any test.
- `afterClose` fires on the first navigator change after the dialog's screen left the stack, then offers on a microtask (never inside `nav.subscribe`).
