# Lablo IPTV: relay leg 565 opening prompt (written 2026-12-14 by leg 564)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `59dacd66` (leg 564: 96f split, 96f1 parked) → `b9e60771` (leg 563's handover) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a`, `96b` (over 96a), `96ab`, `96c` (over 96ab), `96abc`, `96d` (over 96abc), `96abcd`, `96e` (over 96abcd, **re-parked by leg 564** with a shorter `parental.setHint`), `96abcde` (re-parked too), `96f.patch` (over 96abcde, 40 files: 96f1 only), `96abcdef.patch` (all, 228 files). Copies plus `park.sh`, `mutants.py`, `sethint_fix.py` in `<wt>/artifacts/564/`.
- **park.sh for 96f2:** copy it to your job's tmp, set `TMP`/`OUT` to it; tree E = `96abcde.patch` (its setHint step now skips itself), tree F = the worktree; it writes `96f.patch` (96f1 + your part) and `96abcdef.patch`. Check `D equals the parked 96abcd` and the file counts.
- 96a-96e built and green; 96f1 built and green. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96f2 over 96abcdef
- `git -C <wt> apply` the run folder's `96abcdef.patch` first.
- RELAY: `grep -n "96f2\. " <wt>/RELAY.md` (the split under 96f, written by leg 564). Spec `<wt>/docs/design/ux-pass.md` S3 and S4 (`grep -n "### S3\|### S4"`, about lines 117-146). Question 2 is still open: build (a), the password in plain text at first start only (`TextField` `revealed`, `screen-keyboard.ts` `kindOf` reads `data-kind`).
- The source rows are now phone 0, xtream 1, m3u 2, restore 3: e2e walks use `toSourceRow(remote, 'xtream' | 'm3u' | …)` from `e2e/onboard.ts`; the engines onboarding walk goes two Downs to M3U.
- S3's `fields/4` walks (spec lists them) plus the Xtream form's epg/name typing in `onboarding.spec.ts` move to the M3U form. Check again for inline key-code walks (`grep -n "'ArrowDown', 'Enter'" e2e/*.ts`: tv-bundle, no-production, start-throttled walk the M3U form by raw keys).
- Run text-fit (`-g "normal text"`, 2.5 min) after any word change. Then 96f3 (question 3 (a): "Rename" in a source's menu) if there is room.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, then 96f once all its parts are built. **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (expects `player/(actions|card)/0` after the first play; 96b opens the bar on `actions/1`; noted under 96b in RELAY).
- If A's 96f2 work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's questions: 2 and 3 built as (a) (96f2, 96f3); native reviews now also 96f1's Arabic (`onboarding.sourceBody`, `onboarding.phoneHint`, `onboarding.easiest`, `field.serverHint`) and the new `parental.setHint` ×4 (RELAY under 96f1).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 564's notes
- The whole chromium e2e project ran locally (442 tests, 15 min): it is how the three raw-key walks and 96b's `live-preview-scale` pin were found; the parts' own spec runs missed them. Worth repeating once per 96 part that changes walks.
- `telemetry.spec.ts:318` failed once under the full run's load and passed alone.
