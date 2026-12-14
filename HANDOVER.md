# Lablo IPTV: relay leg 567 opening prompt (written 2026-12-14 by leg 566)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `f87b983c` (leg 566: 96f3 parked) → `e97d2280` (leg 565's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a`, `96b` (over 96a), `96ab`, `96c` (over 96ab), `96abc`, `96d` (over 96abc), `96abcd`, `96e` (over 96abcd), `96abcde`, **`96f.patch` (over 96abcde, 54 files: 96f1 + 96f2 + 96f3; 96f is now whole)**, **`96abcdef.patch` (all, 238 files)**. Copies plus `park.sh` and `mutants.py` in `<wt>/artifacts/566/`.
- 96a-96f built and green. Each 96 step stays unticked until its own PR merges (96f1-96f3 are ticked as parts; 96f has its **Next:** line). The watcher's `pr.json` still says "PR #33 failed": ignore it.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96g over 96abcdef
- `git -C <wt> apply` the run folder's `96abcdef.patch` first (it applies clean on HEAD; leg 566 reversed it with `git apply -R`).
- RELAY: `grep -n "96g\. " <wt>/RELAY.md` (line 1313): Setup B, the end of setup (U2, U10, S8, S9, S7). Spec: `<wt>/docs/design/ux-pass.md` U2 at line 166, U10 175, S7 184, S8 193, S9 202 (each section names its files). It is big: split it into parts in RELAY first (as leg 564 split 96f), build part by part, each part re-parks. Its Samsung smoke is `[needs TV]` (memory: Samsung every 5th leg; never ask Omar to act at a TV).
- Parking 96g: a new script from `<wt>/artifacts/566/park.sh`: tree F = HEAD + `96abcdef.patch` (check it equals the parked one), tree G = the worktree without RELAY.md; `96g.patch` = F..G, `96abcdefg.patch` = HEAD..G; check HEAD + either way rebuilds G (`git write-tree` on temp indexes) before cleaning the tree with `git apply -R`.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`, line 1241)
Unchanged from leg 563's plan, written in RELAY under 94g4/94h:
1. PR C = everything after `ada1948a`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create`. Count the checks once listed (no Vercel previews now), arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, six production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy; live checks under 94g4; tick 94g4, 94h and 94.
4. Then one PR each from the parked patches, in order: 96a, 96b, 96c, 96d, 96e, 96f (then 96g if built). **96b's PR must also fix `e2e/live-preview-scale.spec.ts:142`** (expects `player/(actions|card)/0` after the first play; 96b opens the bar on `actions/1`; noted under 96b in RELAY).
- If A's 96g work is in the tree when B's time comes: park it first (tree clean but RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's questions 2 and 3: built as (a) (96f2, 96f3 done). Native reviews (step 46): 96f1's Arabic, `parental.setHint` ×4, 96f2's `field.epg`/`field.epgHint`, and now 96f3's `sources.rename`, `sources.renameTitle`, `sources.nameHint` in ar/fr/es (RELAY under each part).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 566's notes
- 96f3 offers "Rename" only for a source with its login or link: a phone's file is matched by name when sent again (`sameFile`, `onboarding/engine-loader.ts:182`), and a source without its login can't go through the `source` edit (it takes a whole `SourceRecord`).
- To check some day (not verified): `linkHost` (`onboarding/form.ts:101`) cuts at the first `:` after `://`, so a link with a login in it (`http://user:pass@host/…`), if `normalizeLink` keeps it, would name the source "user". The rename's empty name uses the row's host instead (`shownHost`, after the last `@`).
- `e2e/backup-logins.spec.ts` is an e2e:web spec (needs `next start`), so only CI runs it; its source-menu walks open row 0, which didn't move.
