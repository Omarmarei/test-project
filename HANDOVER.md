# Lablo IPTV: relay leg 591 opening prompt (written 2026-12-14 by leg 590)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `219ac3c6` (96l3 parked) → `7b024392` (96l2 parked) → `f3e68f8f` (16 progress rows archived; RELAY.md under 400 KB) → `743ec2bf` → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. **Tree clean** (the parked work reversed with `git apply -R`).
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96l`, each over the one before; cumulative `96ab` … `96abcdefghijkl`. **96j and 96k are whole; 96l has 96l1–96l3 of four parts** (`96l.patch` 28 files; `96abcdefghijkl.patch` 366 files). Copies in `<wt>/artifacts/590/` with `park.sh` (base `96abcdefghijk`, outputs `96l`/`96abcdefghijkl`; run with `OUT=<job tmp>`), `mutants.py` (96l2, 12/12) and `mutants-l3.py` (96l3, 9/9).
- 96g5 (Samsung smoke `[needs TV]`) is still waiting. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.

## Check the time first (`date -u`; the test logs print Cairo time, UTC+2)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): 96l4, the checks
1. `git apply` `96abcdefghijkl.patch`.
2. `grep -n "96l4\." <wt>/RELAY.md`: the whole chromium `pnpm e2e` in foreground chunks under 10 minutes (`--workers=2`; 96b's `live-preview-scale` ×2 known red); the e2e:web `-api` specs that walk a licence form (`playwright.web.config.ts --project=tv`), **including the four 96l3 edited: `licence-link-api`, `licence-seats-api`, `licence-two-tvs-api`, `sync-tvs-api`** (their join button now reads `lock.have`); `build:tv` budgets (licence.js). Then re-park (`park.sh`), tick 96l4 (96l stays unticked until its PR), log it.
3. If 12:30Z comes first: park what is green (a `96l-wip` note in the plan for what is left) and go to B.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
Unchanged from leg 588's prompt (RELAY's 94g4 lines and the 96 steps' per-PR lines hold it): PR C = everything after `ada1948a`; leave the tree clean except RELAY.md; secrets scan `origin/main..HEAD`; flip public in its own call, push, `gh pr create`; count the checks, arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the same PR; the six production migrations before the merge with `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin` (main: `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin: `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`; pre-flight first, a schema query after each; `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row); after the merge the 94g4 live checks, then tick 94g4, 94h and 94; then one PR each from the parked patches 96a … 96l.

## Open items for Omar (unchanged, plus 96l's)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: leg 583's list, `welcome.*`, `tips.next/skip/done`, 96k's `licence.buyHow`/`buyFull`/`buyElsewhere`/`buyPromise`, the website's `buy.promise`, `lock.offlineTitle`/`stillOffline`/`connection`; **96l2:** `licence.linkStep1`, `linkStep2`, `linkPhoneRoute`, `newLinkCode`, `addTvBody`, `addTvField`, `addTvRequired`, `addTvLength`, `addTvInvalid`, `addTvUnknown`, `addTvNewCode`, `addTvFailed`, `addTvJoinFailed` ("link code" = ar "رمز الربط", fr "code de liaison", es "código de vinculación"); **96l3:** `licence.about`, `codeBody`, `join`, `linkType`, `send`, `removeCappedTitle`.
- For review in 96l's PR (RELAY 96l3's note): a seated TV's "Type your Lablo code" still opens the link screen, whose own button types the code (a second press); routing it straight to the typing screen was left out of T12's scope.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700. Omar keeps the repo flip (decision 14).
