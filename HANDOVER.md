# Lablo IPTV: relay leg 588 opening prompt (written 2026-12-14 by leg 587)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `fca877c0` (96k2 done and parked) → `26872fbe` (leg 586's handover) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. **Tree clean.**
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96k`, each over the one before, cumulative `96ab` … `96abcdefghijk`. **96j is whole and green.** **`96k.patch` = 96k1 + 96k2 (green, 41 files)**, over `96abcdefghij.patch`; `96abcdefghijk.patch` = all (353 files). Copies plus `park.sh` (base `96abcdefghij`, outputs `96k`/`96abcdefghijk`), `mutants.py` and `mutants.log` are in `<wt>/artifacts/587/`. To leave the tree clean, `git apply -R` the cumulative patch.
- 96g5 (Samsung smoke `[needs TV]`) is still waiting. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.

## Check the time first (`date -u`; the test logs print Cairo time, UTC+2)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. `git apply` `96abcdefghijk.patch` (one patch puts 96a … 96k2 in the tree).
2. **96k3** (T4, the offline lock): `grep -n "96k3" <wt>/RELAY.md` lists the musts; spec `<wt>/docs/design/ux-pass.md` T4 (~:293). Code: `apps/tv/src/licence/screens/lock-card.ts` (~38, `LOCK_ACTIONS`, focus special case ~121), `LockCard.tsx` (~60 title, ~84 Buy primary), `licence.ts:51-67` (`LicenceFileOptions`), `main.tsx` ~870-880, `settings/connection-check.ts:43`. The lock card's walks: `grep -rn "lock/actions\|licence-lock/actions" e2e` (dev and `-api` specs: on the real API a TV is `exempt` after its first create, see memory `iptv-licence-create-run`). Re-park with `artifacts/587/park.sh` (copy to `artifacts/<leg>/`), then **96k4** (the checks: whole chromium `pnpm e2e`, the `-api` licence specs under `playwright.web.config.ts`, `build:tv` budgets; settings.js is at 182.2/200 KB).
3. At the context check, stop mid-step the usual way: park green work, and list WIP file by file.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
Same as in leg 586's prompt. PR C = everything after `ada1948a`.
1. Run the secrets scan on `origin/main..HEAD`.
2. Flip the repo public in its own call, push, then `gh pr create`.
3. Once CI lists the checks, count them and arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`. In the same PR, fix CLAUDE.md's "--min-checks 20" (and 23) line.
4. Before the merge, run the six production migrations with `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`:
   - main: `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`
   - admin: `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`
   Run the read-only pre-flight first and a schema query after each. For `AdminSetting`, expect three CHECKs, `lablo_admin_app` with SELECT/INSERT/UPDATE, and no row.
5. After the merge, do the live checks under 94g4, then tick 94g4, 94h and 94.
6. Then open one PR each from the parked patches, 96a … 96k, with the per-PR musts listed under each step in RELAY.
   - 96j's musts are in its "96j is whole (leg 585)" line.
   - **96k's PR changes apps/web too** (the phone page's `buy.promise` in 4 languages). So CI `web` runs, lablo.net deploys on merge, and the live check is the phone buy page reading "Pay once, no subscription. Refund within 14 days."
- If A's work is in the tree when B's time comes, park it first (name it `96k-wip` if not green; leave the tree clean except RELAY.md), then do PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: leg 583's list, plus `welcome.*`, `tips.next/skip/done`, and from 96k1: `licence.buyHow`, `licence.buyFull`, `licence.buyElsewhere`, `licence.buyPromise`, and the website's `buy.promise`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700. Omar keeps the repo flip (decision 14).

## Leg 587's notes
- 96k2 added a behaviour beyond the spec: while the Licence page is open, the focus follows its button when the buttons change (`licence-page.ts` `open()`'s view watcher, `screen.remember`). Without it, "Check now" pressed on a trial would land on "Close" once Buy went. After a purchase through the real API's `exempt` gap the focus ends on "Show the Lablo code", not the button bought from. That is within the rule and noted in `licence-paymentwall-api` and `licence-reinstall-api`.
- The `-api` walks were fixed by a subagent (34/34 green under the web config). One batch's onboarding stalled under load (`data-ready` never true) and passed when re-run unchanged.
- The memory index `MEMORY.md` is about 19.6 KB. A hook asks to bring it under 17.1 KB (shorten the longest lines, move detail into topic files): leg 587 started on it.
