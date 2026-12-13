# Lablo IPTV: relay leg 542 opening prompt (written 2026-12-13 by leg 541)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `106ef830` (94g2b) → `7dc1f50f` (plan archive) → `c66a54f1` (leg 540's handover) → `b648a34a` (94g2a) → `cd870aa9` (94g1) → `ada1948a` (PR #33's merge = `origin/main`).
- Everything up to `106ef830` is pushed to the relay branch. The watcher's `pr.json` still says "PR #33 failed / repo private". Ignore it: #33 was merged by hand.
- First thing in the worktree: `pnpm --dir <wt>/apps/admin exec prisma generate` if tsc says a model is missing (the generated client is gitignored).

## First: lablo.net still runs PR #31's code (DoD 4 for PR B)
- Vercel refused every deploy on 2026-12-13 ("Deployment rate limited — retry in 24 hours", 12:04Z and 12:17Z). **Don't open a PR before about 12:30Z on 2026-12-14.**
- After that, the next merge to `main` deploys PR B's code.
  - If 94g is not finished by then, open a PR with what is committed: 94g1, 94g2a, 94g2b and docs. `verify:web` was not run locally for 94g2b's `apps/web/admin/control.ts` change (only the admin reads it; web tsc green); CI's `web` job covers it.
  - **Two migrations go with it, both run before the merge:**
    - main database `20261217100000_config_release_upload` (94g1, a GRANT): `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main`, then check the grant with a read-only query;
    - admin database `20261218100000_config_draft` (94g2a, the `ConfigDraft` table): see if `prod-migrate.sh` takes an `admin` target (read the script). The admin database's runbook is `docs/runbooks/admin.md`.
- After the merge, `gh api repos/Omarmarei/test-project/commits/<merge>/statuses`: `Vercel – lablo` must reach success.
- Live check:
  - `/v1/cron/daily` without the secret is refused.
  - After 06:00 UTC, a read-only query shows `DailyStat` rows and `JobRun` `daily`. The first run sends last week's digest.

## Then: 94g3, diff, download, upload, rollback, expiry (1 leg)
- Read `<wt>/RELAY.md`: grep `94g3. Diff` (one line: the full brief). The 94g2b line above it says what exists (grep `94g2b. The page`).
- Read what 94g3 builds on:
  - `apps/admin/src/server/control.ts` (`controlView`, `currentDraft`, `startDraft`, `saveDraft`, `discardDraft`, `ControlAnswer`): the upload's action and the rollback's "new draft from an older release" go here. Start is refused while a draft exists.
  - `apps/admin/src/app/control/page.tsx`: the diff, the download link, the upload form and the expiry warning go on this page.
  - `apps/web/admin/control.ts` (`panelLiveConfig`, `checkUpload` re-exports), and `checkUpload` in `apps/web/src/server/live-config.ts`.
  - The download's model: `apps/admin/src/app/vat/csv/route.ts` (a `guardedRoute` GET).
- Tests to extend: `apps/admin/test/control.admin.test.ts` (seeds this file's TVs in country AQ, versions 9.8.x), and a walk step after the control room's one in `apps/admin/e2e/walk.spec.ts`. That step logs in with TOTP, and a TOTP login counts as a step-up.
- After 94g3: 94g4 (takedowns, the production migrations, PR C). After 94g comes 94h.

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
- The config expires on 2027-06-07. No secret rotation is pending. Legs are capped at 700; leg 542 is next.

## Gotchas (not in memory)
- `checkUpload` can't know the site's licence key: the panel has no `LABLO_LICENCE_KEY`. So an upload must keep **every** token key of the bundled file.
- 94g3's insert must make the `ConfigRelease` row's id itself: `r` plus 32 lowercase hex characters (CHECK `ConfigRelease_id`). There is no sequence to grant.
- A draft never carries `issuedAt` or `expiresAt` (`draftProblems` refuses them). The rollback's draft is `draftOf(<older release's doc>)`; TVs refuse an older doc, so it must be signed anew.
- The audit of a save keeps only the edit's kind and the revision, never the hosts a block names. Keep the upload's audit free of hosts too (the release's text holds only hashes).
- The live test database has no `ConfigRelease`, so `baseId` is always `bundled` in tests. A test for a release base needs a dev-signed release row.
- The plan file is 1.19 MB, but `relay_archive.py` moves only about 1 row a leg, because the open phase 94 holds the bulk. Run it, commit its result, move on.
