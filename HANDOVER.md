# Lablo IPTV: relay leg 541 opening prompt (written 2026-12-13 by leg 540)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `b648a34a` (94g2a) → `cc47e836` (leg 539's handover) → `cd870aa9` (94g1) → `ada1948a` (PR #33's merge = `origin/main`).
- Everything up to `b648a34a` is pushed to the relay branch. The watcher's `pr.json` says "PR #33 failed / repo private". Ignore it: #33 was merged by hand.

## First: lablo.net still runs PR #31's code (DoD 4 for PR B)
- Vercel refused every deploy on 2026-12-13 ("Deployment rate limited — retry in 24 hours", 12:04Z and 12:17Z). **Don't open a PR before about 12:30Z on 2026-12-14.**
- After that, the next merge to `main` deploys PR B's code.
  - If 94g is not finished by then, open a PR with what is committed: 94g1, 94g2a and docs.
  - **Two migrations go with it, both run before the merge:**
    - main database `20261217100000_config_release_upload` (94g1, a GRANT): `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main`, then check the grant with a read-only query;
    - admin database `20261218100000_config_draft` (94g2a, the `ConfigDraft` table): see if `prod-migrate.sh` takes an `admin` target (read the script). The admin database's runbook is `docs/runbooks/admin.md`.
- After the merge, `gh api repos/Omarmarei/test-project/commits/<merge>/statuses`: `Vercel – lablo` must reach success.
- Live check:
  - `/v1/cron/daily` without the secret is refused.
  - After 06:00 UTC, a read-only query shows `DailyStat` rows and `JobRun` `daily`. The first run sends last week's digest.

## Then: 94g2b, the page, its saves and the impact preview (1 leg)
- Read `<wt>/RELAY.md`: grep `94g2b. The page`. That one line is the full brief: files, line ranges, pins and tests. Also read the 94g2a line just above it, and the "Decided (leg 540)" line above that.
- Read the draft module: `apps/admin/src/server/control-draft.ts` (`Draft`, `DraftEdit`, `applyEdit`, `draftProblems`, `draftOf`, `draftText`). Its tests are in `apps/admin/test/control-draft.test.ts`.
- Read `apps/web/admin/control.ts` (22 lines: `panelLiveConfig`, the upload check's re-exports).
- The model to copy: `closeFlag` in `apps/admin/src/server/watch.ts` 43-65, `closeWatchAction` in `src/app/actions.ts` 151-153, `src/ui/WatchClose.tsx`.
- After 94g2b: 94g3, then 94g4. PR C opens at the end of 94g4. After 94g comes 94h.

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
- Earlier ones, unchanged:
  - 94a's Vercel setup; the UX pass's 9 questions; 94c6's counsel line.
  - The Samsung questions; step 42's TV checks.
  - Native reviews (fr/es, 97's Arabic, 94f2's words); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- The config expires on 2027-06-07. No secret rotation is pending. Legs are capped at 700; leg 541 is next.

## Gotchas (not in memory)
- `checkUpload` can't know the site's licence key: the panel has no `LABLO_LICENCE_KEY`. So an upload must keep **every** token key of the bundled file.
- 94g3's insert must make the `ConfigRelease` row's id itself: `r` plus 32 lowercase hex characters (CHECK `ConfigRelease_id`). A `ConfigDraft` id is `d` plus 32 hex (CHECK `ConfigDraft_id`). Neither table has a sequence to grant.
- A draft never carries `issuedAt` or `expiresAt`. `draftProblems` refuses them, as `sign --in`'s `stampDoc` does.
- `applyEdit` returns `bad-value` for a number or name out of range (grace, tunable, sampling, minVersion), and `invalid` for a draft the signer would refuse after the edit (e.g. a lock rule placed after a catch-all).
- Licence and web rules: the first match decides, so the form must offer `place: 'first' | 'last'`. Kill rules have no order, so `kill.add` appends.
- The plan file is 1.19 MB, but `relay_archive.py` moves only about 1 row a leg, because the open phase 94 holds the bulk. Run it, commit its result, move on.
