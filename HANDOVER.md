# Lablo IPTV: relay leg 578 opening prompt (written 2026-12-14 by leg 577)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `342a7886` (96i4 done and parked) → `8d2186ed` (leg 576's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96i` each over the one before, and the cumulative `96ab` … `96abcdefghi` (306 files, green). **Leg 577 re-made `96i.patch` (96i1-96i4, 64 files) and `96abcdefghi.patch`**; the others are unchanged. Copies, `park.sh` (re-parks 96i over `96abcdefgh.patch` with checks) and `mutants.py` in `<wt>/artifacts/577/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **96i5, "What's new"** (RELAY: `grep -n "96i5\. " <wt>/RELAY.md`, about line 1349, with its "Order at the start" note; spec `docs/design/ux-pass.md` L8, `grep -n "### L8" docs/design/ux-pass.md`). `git -C <wt> apply` the run folder's `96abcdefghi.patch` first; re-park with `artifacts/577/park.sh` (`OUT=<job tmp>/park`), then `git apply -R`.
2. Then 96i6 (tips in the usage report; changes apps/web: `verify:web`).
- main.js is at 477.3 KB of 500 (tizen); words go in tips.js.
- The whole chromium e2e on the cumulative tree ran this leg (450/454; the 4 accounted for in RELAY under 96i4): no need to repeat it before the PRs.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, about line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`. Flip the repo public alone, then push and `gh pr create`. Count the checks once they are listed (no Vercel previews now). Arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a … 96h, then 96i. The per-PR musts are under each step in RELAY (96b: `live-preview-scale.spec.ts:142`; 96g: e2e:web specs, 96g2's mutants, `verify:web`, and its leg-576 note; 96h: engines and `backup-api`; 96i: `backup-api`, the e2e:web phone specs, the whole `pnpm e2e`).
- If A's work is in the tree when B's time comes, park it first (WIP names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: 96g1 `done.pinNote`, `done.setPin`; 96g2 `error.auth`'s new sentence, `loading.titleYours`, `loading.failedYours`, `done.bodyYours`; 96g3 `loading.guideCount`, `loading.slow`; 96h1 `licence.chip`, `licence.chipPass`; 96h2 `trialWarn.*` ×4; 96i2 `tips.showMe`, `tips.later`, `tips.follow.*`; 96i3 `tips.{keyboard,kids,sleep,helper}.*`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 577's notes
- The key strip (96i4) is only the mechanism: `tipStrip.show(text)` in main (`lazy/tip-strip.tsx`) shows it straight, with no budget. The watch group's W1/W2 add the budget path (offer → `painted` → mark, like `tipOffers`), their words in tips.js, and a CSS modifier that lifts the strip above the player's bar (it sits at the bottom centre of the safe area).
- For 96i's PR, also say: the strip sits at the bottom (at the top it covered the header's Guide button).
- Leg 576's notes still hold: `pnpm build:web` before e2e:web; `answerTip`/`tipsShown` in `e2e/alerts.ts`; "Show me" opens a Settings of its own (Back twice); run mutation scripts with `python -X utf8 -I`; the three design choices for 96i's PR (helper tip when the phone's screen closes; keyboard tip once the second keyboard closed; no kids tip for "Set as kids").
