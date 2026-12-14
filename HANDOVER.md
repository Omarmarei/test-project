# Lablo IPTV: relay leg 586 opening prompt (written 2026-12-14 by leg 585)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `d38a86a4` (96k1 partial) → `e564432e` (96k split) → `fafdfcbf` (96j5c done) → `f74b5215` (RELAY.md archived, 383 KB) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a` … `96j` each over the one before, cumulative `96ab` … `96abcdefghij`. **96j is whole and green** (96j1–96j5, 38 files; cumulative 337). Plus **`96k1-wip.patch`** (2 files over `96abcdefghij.patch`, NOT green). Copies and the scripts in `<wt>/artifacts/585/` (`park-wip.sh`, `mutants.py`). To leave the tree clean: `git apply -R` the WIP patch, then the cumulative.
- 96g5 (Samsung smoke `[needs TV]`) still waits. Each 96 step stays unticked until its own PR merges. The watcher's `pr.json` still says "PR #33 failed": ignore it.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit)
1. **Finish 96k1** (T9 + T10, the Buy screen): `grep -n "96k1" <wt>/RELAY.md` and read 96k1's line and its "Leg 585 (partial…)" note just under it: it lists what's done and the 9 steps left, in order, with file and line pointers. Spec: `<wt>/docs/design/ux-pass.md` T9 :359, T10 :368. Start with `git apply` `96abcdefghij.patch` then `96k1-wip.patch`.
2. Then 96k2 (T3, the Licence page's button order: 31 order checks in 15 e2e specs), 96k3 (T4), 96k4 (checks), as the split under 96k says.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
Unchanged from leg 583's prompt: PR C = everything after `ada1948a`; secrets scan `origin/main..HEAD`; flip public alone, push, `gh pr create`; count the checks once listed; arm `relay.py pr … --min-checks <count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR. Before the merge, the six production migrations (main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`) with `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`, read-only pre-flight and a schema query after each (`AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row). After the merge: live checks under 94g4; tick 94g4, 94h, 94. Then one PR each from the parked patches, 96a … 96j (per-PR musts under each step in RELAY; 96j's are in its "96j is whole (leg 585)" line: `TIP_IDS` changes apps/web, the `POST /v1/telemetry` live check, Omar's press-these-keys with `&tour=on`).
- If A's work is in the tree when B's time comes, park it first (`96k-wip` names if not green; the tree clean except RELAY.md), then PR C.

## Open items for Omar (unchanged)
- Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: leg 583's list plus `welcome.*`, `tips.next/skip/done`; 96k1 will add `licence.buyHow`, `licence.buyFull`, `licence.buyElsewhere` and the new `licence.buyPromise`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 585's notes
- Whole chromium e2e on the cumulative tree: 459/462: `live-preview-scale` ×2 (96b's, known) and `licence-add-tv` (ar-SA) once, an extra pairing session under the full run's load; 2/2 alone. If it fails again in a PR's CI, it's a RELAY flake item.
- The `-api` e2e specs run under `playwright.web.config.ts` (e2e:web), not `--project=chromium`.
