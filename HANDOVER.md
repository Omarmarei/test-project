# Lablo IPTV: relay leg 579 opening prompt (written 2026-12-14 by leg 578)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `97601ef8` (96i5 done and parked) → `36c8f160` (leg 577's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96i` each over the one before, and the cumulative `96ab` … `96abcdefghi` (314 files, green). **Leg 578 re-made `96i.patch` (96i1-96i5, 72 files) and `96abcdefghi.patch`**; the others are unchanged. Copies, `park.sh` (re-parks 96i over `96abcdefgh.patch` with checks) and `mutants.py` in `<wt>/artifacts/578/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **96i6, tips in the usage report** (RELAY: `grep -n "96i6\. " <wt>/RELAY.md`, about line 1351): a `tip` kind in `TELEMETRY_KINDS` (`packages/protocol/src/telemetry-buckets.ts`) with `{ id: <enum of tip ids>, answer: 'show' | 'later' | 'timeout' }`, accepted by apps/web's ingest (no migration); `verify:web` (`pnpm build:web` first; Docker: `pnpm web:db`, `pnpm web:stand-ins`). The tip ids: tips.ts' `CARDS` keys plus `new-<version>` ("What's new", whose answers are `show`/`ok`: decide how `ok` maps, e.g. to `later`, and say so in RELAY). The answers come back in `tips-file.ts`' `handle.answer.then(...)` (main).
   - `git -C <wt> apply` the run folder's `96abcdefghi.patch` first; re-park with `artifacts/578/park.sh` (`OUT=<job tmp>/park`), then `git apply -R`.
- main.js is at 477.8 KB of 500 (tizen).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, about line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`. Flip the repo public alone, then push and `gh pr create`. Count the checks once they are listed (no Vercel previews now). Arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a … 96h, then 96i. The per-PR musts are under each step in RELAY (96b: `live-preview-scale.spec.ts:142`; 96g: e2e:web specs, 96g2's mutants, `verify:web`, and its leg-576 note; 96h: engines and `backup-api`; 96i: `backup-api`, the e2e:web phone specs, the whole `pnpm e2e`, and `verify:web` if 96i6 is in).
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: 96g1 `done.pinNote`, `done.setPin`; 96g2 `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours`; 96g3 `loading.guideCount`, `loading.slow`; 96h1 `licence.chip`, `licence.chipPass`; 96h2 `trialWarn.*` ×4; 96i2 `tips.showMe`, `tips.later`, `tips.follow.*`; 96i3 `tips.{keyboard,kids,sleep,helper}.*`; 96i5 `whatsNew.title`, `whatsNew.ok`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 578's notes
- 96i5's design is in RELAY under 96i5 (leg 578's note). For 96i's PR, also say: `release:check` now has one more intended failure at 1.1.0 (no `WHATS_NEW` entry: the release adds `{ version: '1.1.0', lines: [] }` or lines), and the store listings' "What's new" and `WHATS_NEW` change together at each release.
- Leg 577's and 576's notes still hold: the key strip is the mechanism only (W1/W2 add the budget path); the strip sits at the bottom; `pnpm build:web` before e2e:web; `answerTip`/`tipsShown` in `e2e/alerts.ts`; "Show me" opens a Settings of its own (Back twice); run mutation scripts with `python -X utf8 -I`; the three design choices for 96i's PR (helper tip when the phone's screen closes; keyboard tip once the second keyboard closed; no kids tip for "Set as kids").
