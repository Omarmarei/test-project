# Lablo IPTV: relay leg 582 opening prompt (written 2026-12-14 by leg 581)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `e04b1fc9` (96j3's WIP note) → `705158f8` (leg 580's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96j` each over the one before, cumulative `96ab` … `96abcdefghij` (96j = 96j1–96j2, green). **New from leg 581: `96j3-wip.patch` (17 files, over `96abcdefghij.patch`): 96j3 built but NOT proven green.** Copy and `park-wip.sh` in `<wt>/artifacts/581/`; leg 580's `park.sh` in `artifacts/580/`.
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **Finish 96j3** (RELAY: `grep -n "96j3\. " <wt>/RELAY.md`, about line 1360; read its leg-581 note: what is built, and the **Left, in order** list). `git -C <wt> apply` `96abcdefghij.patch`, then `96j3-wip.patch`. Then: lint, whole `pnpm test`, `pnpm typecheck`, `build:tv`, text-fit (fr/ar large looks `tip-prayer`, `settings-prayer-done`), the **whole chromium `pnpm e2e`** (logged to a file; Arabic or Gulf specs that play, restart and press Back now meet the card: fix each), mutants (list first), then re-park with `artifacts/580/park.sh` (`OUT=<job tmp>/park`; 96j = 96j1–96j3), copy both patches to the run folder, delete `96j3-wip.patch` there, `git apply -R`, tick 96j3.
2. Then 96j4 (the Ramadan card) and 96j5 (U1's tour), as split in RELAY. 96j4 reuses 96j3's `askPrayer` path and `offer(id, card, then)`.
- main.js was 478.2 KB of 500 (tizen) before 96j3.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, about line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`. Flip the repo public alone, then push and `gh pr create`. Count the checks once they are listed (no Vercel previews now). Arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a … 96i, then 96j once whole. The per-PR musts are under each step in RELAY (96b: `live-preview-scale.spec.ts:142`; 96g: e2e:web specs, 96g2's mutants, `verify:web`, its leg-576 note; 96h: engines and `backup-api`; 96i: `backup-api`, the e2e:web phone specs, the whole `pnpm e2e`, `verify:web`, CI's `admin` job; live check `POST /v1/telemetry` with a `tip` event answers `stored: 1`; 96j: onboarding, text-fit, and `POST /v1/telemetry` with `prayer-offer`/`other` answers `stored: 1` once 96j3 is in).
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: as in leg 579's list (96g1 … 96i5), plus 96j1's `done.tipsTitle`, `done.keyOk`, `done.tipOk`, `done.tipGuide`, `done.tipSearch`, **and 96j3's `prayerOffer.title`, `.body`, `.other`, `.choose`, `.done`, `.doneBody`**.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 581's notes (the rest is in memory: iptv-tips-system-gotchas)
- 96j3 changes `@lablo/protocol` (`TIP_IDS` + `prayer-offer`, `TIP_ANSWERS` + `other`): apps/web's CI job runs, and lablo.net's ingest takes the new values on 96j's merge.
- The spec's "header shows the next prayer" doesn't exist (the header shows only the Hijri date, when its switch is on): the e2e checks the stored `prayer` and Settings › Prayer times' `prayer-city`.
- Leg 580's notes still hold (`startWatching(…, atDone?)`; a keycap check measures a Range against `clientWidth` minus padding; tip answers; `whats-new` for any version; `release:check`'s extra intended failure at 1.1.0; `pnpm build:web` before e2e:web; `answerTip`/`tipsShown` in `e2e/alerts.ts`; mutation scripts with `python -X utf8 -I`).
