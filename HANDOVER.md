# Lablo IPTV: relay leg 580 opening prompt (written 2026-12-14 by leg 579)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `0c53ce85` (96i6 done and parked) → `1fa89ccb` (leg 578's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96i` each over the one before, and the cumulative `96ab` … `96abcdefghi` (327 files, green). **Leg 579 re-made `96i.patch` (96i1-96i6, 85 files: 96i is whole) and `96abcdefghi.patch`**; the others are unchanged. Copies, `park.sh` and `mutants.py` in `<wt>/artifacts/579/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **96j: split it first** (RELAY: `grep -n "96j\. " <wt>/RELAY.md`, about line 1354): the welcome tour, the prayer offer, the key hints. Spec `docs/design/ux-pass.md`: L1 :211, U1 :628, L5 :670 (U1 and L5 sit below T2 and "What's new" in the start's order; both go through 96i's tip budget: `tips` in `showLive`, `tipOffers.offer`, `startTrialWarn`'s `settled`). Write the parts under 96j in RELAY (as 96i's split at :1337), commit, then build the first part over `96abcdefghi.patch` (`git -C <wt> apply` it first; park a new `96j.patch` over it and `96abcdefghij.patch`, adapting `artifacts/579/park.sh`; then `git apply -R`).
- main.js is at 478.2 KB of 500 (tizen).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, about line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`. Flip the repo public alone, then push and `gh pr create`. Count the checks once they are listed (no Vercel previews now). Arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a … 96h, then 96i. The per-PR musts are under each step in RELAY (96b: `live-preview-scale.spec.ts:142`; 96g: e2e:web specs, 96g2's mutants, `verify:web`, and its leg-576 note; 96h: engines and `backup-api`; 96i: `backup-api`, the e2e:web phone specs, the whole `pnpm e2e`, `verify:web`, and CI's `admin` job (96i6 touched apps/admin); its live check: `POST /v1/telemetry` with a `tip` event answers `stored: 1`).
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: 96g1 `done.pinNote`, `done.setPin`; 96g2 `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours`; 96g3 `loading.guideCount`, `loading.slow`; 96h1 `licence.chip`, `licence.chipPass`; 96h2 `trialWarn.*` ×4; 96i2 `tips.showMe`, `tips.later`, `tips.follow.*`; 96i3 `tips.{keyboard,kids,sleep,helper}.*`; 96i5 `whatsNew.title`, `whatsNew.ok`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 579's notes
- 96i6's design is in RELAY under 96i6 (leg 579's note). For 96i's PR, also say: the tip answers are `show`/`later`/`ok`/`closed` (the plan's `timeout` never happens: tip cards have no `until`), "What's new" goes out as `whats-new` whatever its version, and tip counts are not in DailyStat (its `metric` CHECK would need a migration): runbook web.md's SQL reads them.
- A new tip card needs its id in `@lablo/protocol`'s `TIP_IDS` too: tips.ts' `CARDS` is typed by it, so typecheck says so.
- Leg 578's and earlier notes still hold: `release:check`'s extra intended failure at 1.1.0 (no `WHATS_NEW` entry); the store listings' "What's new" and `WHATS_NEW` change together; `pnpm build:web` before e2e:web; `answerTip`/`tipsShown` in `e2e/alerts.ts`; "Show me" opens a Settings of its own (Back twice); run mutation scripts with `python -X utf8 -I`; the three design choices for 96i's PR (helper tip when the phone's screen closes; keyboard tip once the second keyboard closed; no kids tip for "Set as kids").
