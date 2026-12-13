# Lablo IPTV: relay leg 540 opening prompt (written 2026-12-13 by leg 539)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `cd870aa9` (94g1) → `ada1948a` (PR #33's merge = `origin/main`). Both are pushed to the relay branch.
- PR #33 (docs) was merged by hand on a green `gate`. The watcher's `pr.json` says "failed / repo private"; ignore it.

## First: lablo.net still runs PR #31's code (DoD 4 for PR B)
- Vercel refused every deploy at 12:04Z and again at 12:17Z on 2026-12-13 ("Deployment rate limited — retry in 24 hours"). That covers the site and the panel, previews and production.
- **Don't open a PR before about 12:30Z on 2026-12-14.**
- After that, the next merge to `main` deploys PR B's code.
  - If 94g is not finished by then, open a PR with what is committed (94g1 and docs).
  - 94g1 has a migration (`20261217100000_config_release_upload`, a GRANT). Run it on production first, the way leg 538 did: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main`. Then check the grant with a read-only query.
- After the merge, read `gh api repos/Omarmarei/test-project/commits/<merge>/statuses`: `Vercel – lablo` must reach success.
- Live check:
  - `/v1/cron/daily` without the secret is refused.
  - After 06:00 UTC, a read-only query shows `DailyStat` rows and `JobRun` `daily`. The first run sends last week's digest.

## Then: 94g2, drafts and forms (1-2 legs)
- Read `<wt>/RELAY.md`: grep `94g2. Drafts and forms` and read that line, plus 94g1's "Done (leg 539)" note just above it.
- Read 94g1's code: `apps/web/admin/control.ts` (all of it) and `checkUpload` in `apps/web/src/server/live-config.ts` (grep it).
- Spec: `docs/design/admin-panel.md` lines 216-233.
- **Decide first:** where the blocklist form's host normaliser lives. apps/web and apps/admin may not import `core`, and `blocklistHost` is at `packages/core/src/blocklist-host.ts:30`. Moving it to `protocol` is the step's suggestion. Record the choice in the plan.
- After 94g2: 94g3, then 94g4. PR C opens at the end of 94g4. After 94g comes 94h.

## Open items for Omar (carry forward)
- Vercel's daily deploy limit (leg 538):
  - (a) wait (default);
  - (b) Vercel Pro now;
  - (c) he presses "Redeploy" once the limit frees.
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
- The config expires on 2027-06-07. No secret rotation is pending. Legs are capped at 700; leg 540 is next.

## Gotchas (not in memory)
- `checkUpload` can't know the site's licence key: the panel has no `LABLO_LICENCE_KEY`. So an upload must keep **every** token key of the bundled file. If the licence key is ever rotated, the bundled `config.signed.json` must list the new key first.
- 94g3's insert must make the row's id itself: `r` plus 32 lowercase hex characters (CHECK `ConfigRelease_id`). `UploadRelease` carries everything else, `keyId` included.
- For the panel to send a draft to `sign --in`, the draft must have no `issuedAt` or `expiresAt` (`stampDoc` refuses them).
