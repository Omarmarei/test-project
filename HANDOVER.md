# Lablo IPTV: relay leg 590 opening prompt (written 2026-12-14 by leg 589)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `4ae8f2e4` (96l split, 96l1 parked) → `260807a3` (six progress rows archived) → `1ca6efa5` → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. **Tree clean** (the parked work reversed with `git apply -R`).
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96l`, each over the one before; cumulative `96ab` … `96abcdefghijkl`. **96j and 96k are whole and green; 96l has 96l1 of four parts.** `96l.patch` = 96l1 (14 files); `96abcdefghijkl.patch` = all (363 files). Copies plus `park.sh` (base `96abcdefghijk`, outputs `96l`/`96abcdefghijkl`) and `mutants.py` in `<wt>/artifacts/589/`.
- 96g5 (Samsung smoke `[needs TV]`) is still waiting. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.

## Check the time first (`date -u`; the test logs print Cairo time, UTC+2)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. `git apply` `96abcdefghijkl.patch`.
2. **96l2** (T6, the link screen and "link code"): `grep -n "96l2\." <wt>/RELAY.md` (the part's list); spec `<wt>/docs/design/ux-pass.md` :318–333 (T6 only). Four catalogs (`en-licence.ts`, `ar.ts`, `fr.ts`, `es.ts`): finish all four before parking.
3. Park with `bash <wt>/artifacts/589/park.sh` (`OUT=<job tmp>`; it diffs against `96abcdefghijk`, so it re-parks `96l` = 96l1 + 96l2), copy both patches to the run folder and `artifacts/<leg>/`, then `git apply -R` the cumulative patch. At the context check, stop mid-step the usual way (park green work; list WIP file by file).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
Unchanged from leg 588's prompt (RELAY's 94g4 lines and the 96 steps' per-PR lines hold it): PR C = everything after `ada1948a`; park any A work first (`96l-wip` if not green) and leave the tree clean except RELAY.md; secrets scan `origin/main..HEAD`; flip public in its own call, push, `gh pr create`; count the checks, arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the same PR; the six production migrations before the merge with `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin` (main: `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin: `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`; pre-flight first, a schema query after each; `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row); after the merge the 94g4 live checks, then tick 94g4, 94h and 94; then one PR each from the parked patches 96a … 96l.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: leg 583's list, plus `welcome.*`, `tips.next/skip/done`, 96k's `licence.buyHow`, `licence.buyFull`, `licence.buyElsewhere`, `licence.buyPromise`, the website's `buy.promise`, `lock.offlineTitle`, `lock.stillOffline`, `lock.connection`; 96l2/96l3 add theirs.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700. Omar keeps the repo flip (decision 14).

## Leg 589's notes
- 96l1 needed no strings; it changed no zone but the forms' `actions`. The link failed row has three buttons (the spec said four).
- `artifacts/589/mutants.py` runs unit mutants in about 6 minutes (17) and the e2e ones about 1 minute each; copy its runner for 96l2/96l3.
- text-fit with `-g "(fr-CA|ar-SA), large"` takes 2.5 minutes at `--workers=2`; its shots are in `artifacts/screenshots/text-fit/<tag>-large-<look>.png`.
