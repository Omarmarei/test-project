# Lablo IPTV: relay leg 589 opening prompt (written 2026-12-14 by leg 588)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `b86a68e2` (96k4 done, 96k whole) → `c09ab51e` (96k3 parked) → `cbec7e51` → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. **Tree clean.**
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96k`, each over the one before; cumulative `96ab` … `96abcdefghijk`. **96j and 96k are whole and green.** `96k.patch` = 96k1–96k3 (51 files); `96abcdefghijk.patch` = all (358 files). Copies plus `park.sh` (base `96abcdefghij`, outputs `96k`/`96abcdefghijk`) and `mutants.py` in `<wt>/artifacts/588/`.
- 96g5 (Samsung smoke `[needs TV]`) is still waiting. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.

## Check the time first (`date -u`; the test logs print Cairo time, UTC+2)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. `git apply` `96abcdefghijk.patch`.
2. **96l** (T6, T12, T11: a second TV and the licence words): `grep -n "96l\." <wt>/RELAY.md`; spec `<wt>/docs/design/ux-pass.md` T6 :318, T11 :377, T12 :386 (read those sections only). It isn't split yet: split it into parts as leg 585 split 96k (RELAY's `96k.` "Split" line), then build the first part.
3. Park it with a copy of `artifacts/588/park.sh` in `artifacts/<leg>/`: base `96abcdefghijk`, outputs `96l` and `96abcdefghijkl`. At the context check, stop mid-step the usual way (park green work; list WIP file by file).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
PR C = everything after `ada1948a`. If A's work is in the tree, park it first (`96l-wip` if not green) and leave the tree clean except RELAY.md.
1. Run the secrets scan on `origin/main..HEAD`.
2. Flip the repo public in its own call, push, then `gh pr create`.
3. Once CI lists the checks, count them and arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`. In the same PR, fix CLAUDE.md's "--min-checks 20" (and 23) line.
4. Before the merge, run the six production migrations with `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`:
   - main: `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`
   - admin: `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`
   Run the read-only pre-flight first and a schema query after each. For `AdminSetting`, expect three CHECKs, `lablo_admin_app` with SELECT/INSERT/UPDATE, and no row.
5. After the merge, do the live checks under 94g4, then tick 94g4, 94h and 94.
6. Then open one PR each from the parked patches, 96a … 96k, with the per-PR musts listed under each step in RELAY.
   - 96j's: its "96j is whole (leg 585)" line. 96k's: its "96k is whole (leg 588)" line (CI `web` runs; the live check is the phone buy page reading "Pay once, no subscription. Refund within 14 days.").

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: leg 583's list, plus `welcome.*`, `tips.next/skip/done`, 96k1's `licence.buyHow`, `licence.buyFull`, `licence.buyElsewhere`, `licence.buyPromise` and the website's `buy.promise`, and 96k3's `lock.offlineTitle`, `lock.stillOffline`, `lock.connection`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700. Omar keeps the repo flip (decision 14).

## Leg 588's notes
- 96k3 differs from the spec in one place: **settings.js has no `openConnection()`**. `Settings.connection` was public already, so main has `openConnection = () => settings.use((file) => file.settings.connection?.open())` (late-bound beside `openSettings`); settings.js is untouched (182.2/200 KB).
- The lock card now updates its buttons on any list change while open (the offline card has its own list), and the focus goes to "Check now" then, as it did for `blocked`.
- The background whole-chromium run was stopped for low memory at 403 tests; its Vite stayed on port 5391 (stopped by PID). The rest ran in the foreground with `--workers=2`. Expect the same: run the whole e2e in foreground chunks under 10 minutes.
