# Lablo IPTV: relay leg 544 opening prompt (written 2026-12-13 by leg 543)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `e6998638` (94g4's register) → `e608ee94` (plan archive) → `65f42849` (leg 542's handover) → `abecd480` (94g3) → … → `cd870aa9` (94g1) → `ada1948a` (PR #33's merge = `origin/main`).
- Everything up to `e6998638` is pushed to the relay branch. The watcher's `pr.json` still says "PR #33 failed / repo private". Ignore it: #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and `pnpm --dir <wt>/apps/admin exec prisma generate` (generated clients are gitignored).

## Step 94g4 is partial: only PR C and its migrations are left
Read the step in `<wt>/RELAY.md` (grep `94g4. Takedown`): its note lists what is done and what is left, in order.
1. **Don't open the PR before about 12:30Z on 2026-12-14** (`date -u`): Vercel refused every deploy on 2026-12-13 ("Deployment rate limited — retry in 24 hours"). If it is still early, start 94h (below) uncommitted, or hand over.
2. **PR C** = everything after `ada1948a`: 94g1, 94g2a, 94g2b, 94g3, 94g4 and docs. Every local check is green as of `e6998638`: lint, typecheck, whole `pnpm test`, `test:admin` (224), `verify:admin` (14 walk steps), `verify:web` (790 tests + 251 e2e), `build:tv`. Open it the project's way (secrets scan with the range form, flip public alone, `gh pr create`, `relay.py pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
3. **Three production migrations, all before the merge** (no word from Omar needed; read-only pre-flight first, then a schema query after each):
   - main: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main` applies `20261217100000_config_release_upload` (a GRANT) and `20261219100000_takedown` (the `Takedown` table, its 7 CHECKs, an INSERT grant). Check: `Takedown`'s columns and `lablo_admin`'s INSERT on `ConfigRelease` and `Takedown`.
   - admin: the same script with `admin` applies `20261218100000_config_draft` (`ConfigDraft`). Check the table exists. Runbook: `docs/runbooks/admin.md`.
4. **After the merge:** `gh api repos/Omarmarei/test-project/commits/<merge>/statuses`: `Vercel – lablo` must reach success. Live check:
   - `/v1/cron/daily` without the secret is refused;
   - after 06:00 UTC, a read-only query shows `DailyStat` rows and `JobRun` `daily` (the first run sends last week's digest);
   - on joudy.lablo.net (if its Vercel project is set up), `/control` and `/takedowns` load behind Access.
   Then tick 94g4 and log it.

## Then: 94h (2-3 legs)
- `<wt>/RELAY.md`: grep `94h. ` (one line). It covers notices in fr/es, the release tracker, the banner, settings and links, and the optional TV items. Spec `docs/design/admin-panel.md` §12 (lines 249-254).

## Open items for Omar (carry forward)
- Vercel's daily deploy limit (leg 538): (a) wait (default); (b) Vercel Pro now; (c) he presses "Redeploy" once the limit frees.
- Leg 534: `PaymentStart` rows. (a) keep them (built), or (b) sweep the unpaid ones after 30 days.
- Leg 529: the counsel line for "Daily totals".
- Leg 527: "Samsung refunds to apply". (a) both (built). The VAT export's columns are his accountant's call.
- Leg 525: Paymentwall's `PAID_AMOUNT`/`PAID_CURRENCY`; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`).
- CI's 53 test `Trial`/`TvCountry` rows: erase (a) or keep (b). Redeem-by day: (a) built.
- `ADMIN_SEAL_KEYS` on the panel's Vercel project.
- Whether `LABLO_ALERT_NTFY_URL` is set on the site's Vercel project (it can't be read without a Vercel login).
- Earlier ones, unchanged: 94a's Vercel setup; the UX pass's 9 questions; 94c6's counsel line; the Samsung questions; step 42's TV checks; native reviews (fr/es, 97's Arabic, 94f2's words); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- The config expires on 2027-06-07 (`/control` warns from 2027-05-08). No secret rotation is pending. Legs are capped at 700; leg 544 is next.

## Gotchas (not in memory)
- The register's `blocklist`/`kill` entries are refused `not-linked` until the draft or the live config holds the rule, so a walk or a live check must block the host in a draft first (walk step 14 does: it cleans `ConfigDraft` and `Takedown` in `finally`).
- The plan file is 1.19 MB, but `relay_archive.py` moves only about 1 row a leg (open phase 94 holds the bulk). Run it, commit its result, move on.
