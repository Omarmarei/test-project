# Lablo IPTV: relay leg 543 opening prompt (written 2026-12-13 by leg 542)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `abecd480` (94g3) → `b96447ae` (plan archive) → `74f0b560` (leg 541's handover) → `106ef830` (94g2b) → `b648a34a` (94g2a) → `cd870aa9` (94g1) → `ada1948a` (PR #33's merge = `origin/main`).
- Everything up to `abecd480` is pushed to the relay branch. The watcher's `pr.json` still says "PR #33 failed / repo private". Ignore it: #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/admin exec prisma generate` (the generated client is gitignored).

## First: lablo.net still runs PR #31's code (DoD 4 for PR B)
- Vercel refused every deploy on 2026-12-13 ("Deployment rate limited — retry in 24 hours", 12:04Z and 12:17Z). **Don't open a PR before about 12:30Z on 2026-12-14** (`date -u`).
- After that, the next merge to `main` deploys PR B's code.
  - If 94g4 is not finished by then, open a PR with what is committed: 94g1, 94g2a, 94g2b, 94g3 and docs. `verify:web` was not run locally for `apps/web/admin/control.ts` (94g2b's and 94g3's changes; only the admin reads it; web tsc green); CI's `web` job covers it.
  - **Two migrations go with it, both run before the merge:**
    - main database `20261217100000_config_release_upload` (94g1, a GRANT; 94g3's upload needs it): `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main`, then check the grant with a read-only query;
    - admin database `20261218100000_config_draft` (94g2a, the `ConfigDraft` table): see if `prod-migrate.sh` takes an `admin` target (read the script). The admin database's runbook is `docs/runbooks/admin.md`.
- After the merge, `gh api repos/Omarmarei/test-project/commits/<merge>/statuses`: `Vercel – lablo` must reach success.
- Live check:
  - `/v1/cron/daily` without the secret is refused.
  - After 06:00 UTC, a read-only query shows `DailyStat` rows and `JobRun` `daily`. The first run sends last week's digest.

## Then: 94g4, takedown register, verify, PR C (1 leg)
- Read `<wt>/RELAY.md`: grep `94g4. Takedown` (one line: the full brief). The 94g3 line above it says what exists (grep `94g3. Diff`).
- 94g3 left: `/control` has the diff, the download (`/control/draft`), the upload (`uploadReleaseAction`), "Earlier configs" with "Draft from this" (`rollbackDraftAction`) and the expiry warning. Server code: `apps/admin/src/server/control.ts` (`uploadRelease`, `rollbackDraft`, `draftDownload`, `expiryWarning`), `control-diff.ts`; `releaseHistory`/`releaseConfig` in `apps/web/admin/control.ts`. Runbook admin.md "Publishing a config".
- The takedown's "linked rule" can name a blocklist edit or a kill rule's id from the draft; its host column is the operator record (spec `docs/design/admin-panel.md` §9 and line 264).
- After 94g comes 94h.

## Open items for Omar (carry forward)
- Vercel's daily deploy limit (leg 538): (a) wait (default); (b) Vercel Pro now; (c) he presses "Redeploy" once the limit frees.
- Leg 534: `PaymentStart` rows. (a) keep them (built), or (b) sweep the unpaid ones after 30 days.
- Leg 529: the counsel line for "Daily totals".
- Leg 527: "Samsung refunds to apply". (a) both (built). The VAT export's columns are his accountant's call.
- Leg 525: Paymentwall's `PAID_AMOUNT`/`PAID_CURRENCY`; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`).
- CI's 53 test `Trial`/`TvCountry` rows: erase (a) or keep (b). Redeem-by day: (a) built.
- `ADMIN_SEAL_KEYS` on the panel's Vercel project.
- Whether `LABLO_ALERT_NTFY_URL` is set on the site's Vercel project (it can't be read without a Vercel login). The panel's upload push goes through the same ntfy setup.
- Earlier ones, unchanged:
  - 94a's Vercel setup; the UX pass's 9 questions; 94c6's counsel line.
  - The Samsung questions; step 42's TV checks.
  - Native reviews (fr/es, 97's Arabic, 94f2's words); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- The config expires on 2027-06-07 (`/control` warns from 2027-05-08). No secret rotation is pending. Legs are capped at 700; leg 543 is next.

## Gotchas (not in memory)
- The admin tests can't sign with a production key: `control.admin.test.ts` mocks `@lablo/web/admin`'s `uploadKeys` to the `stranger` key (`apps/admin/test/config-files.ts` signs files). A stranger-signed release is stored but never live there (`checkRelease` uses keys.json's keys), so the same file uploaded twice hits the `issuedAt` unique index (`not-newer`). A dev-signed release seeded as owner is live off Vercel.
- `checkUpload` refuses an `issuedAt` more than a day past the server clock: in tests, signed files are at most 4 days after the committed doc (2026-12-09 19:45Z) while the clock stays at 2026-12-13 09:00Z (the step-up must stay fresh).
- The walk's step 13 seeds two dev-signed releases in the e2e main database and deletes them in `finally`, so later steps see the bundled file again.
- The plan file is 1.19 MB, but `relay_archive.py` moves only about 1 row a leg, because the open phase 94 holds the bulk. Run it, commit its result, move on.
