# Lablo IPTV: relay leg 577 opening prompt (written 2026-12-14 by leg 576)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `942aead2` (96i3 done and parked) → `d68eea9a` (leg 575's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96i` each over the one before, and the cumulative `96ab` … `96abcdefghi` (297 files, green). **Leg 576 re-made `96g.patch`, `96abcdefg`, `96abcdefgh`, `96i` and `96abcdefghi`** (four stale 96g tests folded into 96g; `96h.patch` unchanged; the `-wip3` files are gone). Copies, `park.sh` (the re-park with checks) and `mutants.py` in `<wt>/artifacts/576/` (gitignored).
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **Whole chromium e2e on the cumulative tree** (worth it before the PRs: 96g's leg never ran `keyboard`/`tv-bundle`, and leg 576 found four tests stale since 96g1/96g4). `git -C <wt> apply` the run folder's `96abcdefghi.patch`, `pnpm build:tv`, then `pnpm exec playwright test --project=chromium > <log> 2>&1` alone (memory: about 16 min; nothing else heavy meanwhile; a part that dies of low memory is re-run by file). Fix each failure in the patch that caused it: a test stale from part X goes into `96X.patch` (adapt `artifacts/576/park.sh`, which folds named files into 96g and re-makes every later cumulative patch with checks). Known: `live-preview-scale.spec.ts:142` is 96b's (noted under 96b).
2. Then **96i4, the key strip** (RELAY: `grep -n "96i4\. " <wt>/RELAY.md`, about line 1347; spec `docs/design/ux-pass.md` L2 :608-640). Re-park as 96i (park.sh's 96i half).
- main.js is at 476.6 KB of 500 (tizen); words go in tips.js.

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

## Leg 576's notes
- e2e:web runs `next start`: `pnpm build:web` first after web-side patches are applied (Docker was up).
- `e2e/alerts.ts` now has `answerTip(page, id, back)` and `tipsShown(page)`: use them wherever a flow meets a tip card.
- A tip's "Show me" opens its page in a Settings of its own over the current one: from Settings, Back twice to return.
- Mutation scripts: run `python -X utf8 -I` (`-I` ignores `PYTHONIOENCODING`; the handover's old hint was wrong); `artifacts/576/mutants.py` also reconfigures stdout.
- For 96i's PR, say the three design choices: the helper tip when the screen the phone was taken on closes; the keyboard tip once the second keyboard closed; no kids tip for "Set as kids".
