# Lablo IPTV: relay leg 550 opening prompt (written 2026-12-13 by leg 549)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `410dbf44` (archive 3 progress rows) → `842bbccb` (94h5b) → `e576da59` (leg 548's handover) → `844772da` → `a0dcbdaa` (Vercel main only, **pushed**; no Vercel build seen on it at leg 549) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Step 94 is built; only PR C is left (`<wt>/RELAY.md`, grep `94g4. Takedown`)
1. **Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily limit; leg 549 ended 17:30Z on the 13th).
   **If earlier:** don't open PR C and don't idle. Build step 96a (`<wt>/RELAY.md`, grep `96a. \*\*main.js headroom`; spec `docs/design/ux-pass.md`) **uncommitted** (memory: overlap CI with the next step). At your stop, park it: `git -C <wt> diff > C:/Users/Omarm/.claude/relay/iptv-20261101-214120/96a.patch` plus any new files copied beside it, list them in next.md, then `git -C <wt> checkout -- <the files>` so the tree is clean for PR C.
2. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks green as of `842bbccb` (lint, typecheck, whole `pnpm test`, `verify:admin` 251 tests + walk 18/18). Open it the project's way: secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). **Check count:** with no Vercel previews a PR lists 2 fewer checks, so count them once all are listed (`gh pr checks <N>`) and arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`; fix CLAUDE.md's "--min-checks 20" line (and 23) in the PR.
3. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload` + `20261219100000_takedown` + `20261221100000_site_notice`; admin `20261218100000_config_draft` + `20261220100000_store_submission` + `20261222100000_admin_setting` (`bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`). Check `AdminSetting`: three CHECKs (`_id`, `_zone`, `_weekStart`), `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
4. After the merge: both projects deploy (Vercel status on the merge commit); the live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` after 06:00 UTC, `/control`, `/takedowns`, `/releases`, `/notice`, `/security`, `/links`, `/settings` on joudy.lablo.net if set up; `/settings` shows "Cairo days … Sunday to Saturday" and the zone form; the website's names say "Not noted yet" until the first 06:00 UTC run after the deploy), lablo.net's home in `?lang=ar` with no banner. Tick 94g4, 94h (the optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
5. Then step 96 (one PR per part): 96a first (apply `96a.patch` if a leg parked one).

## Open items for Omar (unchanged)
Vercel's daily limit (main-only now; his other projects share the account's 100/day); `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; the UX pass's 9 questions; native reviews. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700.

## Leg 549's notes
- 94h5b's design (written in the step): the zone moves only the home's live today/yesterday; the week start moves the sales and app health weeks; every report built from `DailyStat` stays Cairo days. If Omar asks why the sales page ignores the zone, that note is the answer.
- The plan file stays about 1.2 MB after archiving: the archiver moves only finished phases, and phase 25 (step 94) and 26 (step 96) are open. It will shrink once 94 is ticked.
