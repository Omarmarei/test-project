# Lablo IPTV: relay leg 514 opening prompt (written 2026-12-13 by leg 513)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #27's CI runs** (the watcher makes it private after the merge or a failure).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2 (two new at its top, leg 513).

## Git state to expect
- **PR #26 (42b) merged** `dded30b4` at 01:49 Cairo, checked live (Vercel `success` on both projects, health 200, repo private); worktree merged with `origin/main` (`a2d53470`).
- **PR #27 open and armed** (95h: `test(e2e): no test browser reaches production`), head `229f213f`, CI started 2026-12-12T23:51Z, `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. At the handover 16 of 22 checks had passed (engines walks and admin among them), none failed. `RELAY pr --run iptv-20261101-214120` shows the state.
- Local commits after it, not pushed: `d309c82c` (94d's split, the progress row) and this handover's commit. `git status` clean apart from gitignored `artifacts/`.

## Next, in order
1. **On PR #27's notice.** Failed: `gh run view <id> --log-failed`, fix, commit only the fix, `node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`, flip public alone, push, `RELAY pr` again. Merged: `git -C <wt> fetch` + merge `origin/main`; Vercel status on the merge commit + health 200; then 95h's done-when, read-only: `node <wt>/artifacts/511-tools/prod-lastcheck.cjs "D:/My Secrets/Lablo/production.env" "<wt>" 2026-12-12T23:51:00Z`. `since_deploy` must be 0 from PR #27's own CI (before it: 603 `Trial`, 53 checked, 53 `TvCountry`). A row since then from EG is a local run from another session's old code; from US, a CI run without the flag: find which job. Tick 95h (RELAY.md, grep `95h. \*\*Test TV builds`), update the omar-checklist item "Erase the test TVs" with the final count, add a progress row.
2. **94d1. The data, the seal and redeem-by** (RELAY.md: grep `94d's parts`; read the code map, the Rules, the **Review (leg 513)** lines 1-12, then 94d1). The Review lines override the part's text: e.g. `config/admin-seal.json` is `{ production, dev }`, `ADMIN_SEAL_KEYS` is optional, `VoucherBatch.sealKeyId` is dropped, `Voucher.lastUsedAt`/`closedAt` are added, redeem-by keeps a TV's own receipt. Production migration: pre-flight, `prisma migrate deploy` before the group's merge, schema query (no word needed). One PR for all of 94d.

## Open items for Omar (carry forward)
- New (leg 513): erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b); the redeem-by day end: anywhere on earth (a, the relay's default) or Cairo (b).
- From 94d1 on: setting `ADMIN_SEAL_KEYS` on the panel's Vercel project, and counsel's review of the privacy line "generated codes kept encrypted": add both to omar-checklist when 94d1 builds them.
- Earlier: admin work 94d 3, 94e 3-4, 94f 3-4, 94g 3-4, 94h 2-3 legs; 94a waits on his Vercel setup and the live login check. The UX pass's 9 questions; block/unblock a test TV of his own; the counsel line for 94c6's legal text; whether the 55" Samsung replaces the 32".
- Still open: admin desk's optional Vercel values, a spare passkey; the retention rule against erasing licences; `LABLO_WEB_PRICES`, the Arabic `$US 24.99`, the Samsung follow-up ticket; step 42's 8 h soak and the 42a/42b TV checks; native reviews of fr/es; Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 514 is next.

## Choices to tell Omar (none needs his word)
- 95h blocks production at the browser's resolver (`--host-resolver-rules`), not by routing each spec: it covers 150 specs, their Blob workers and WebSockets with no fixture change, and Chromium 68 too (the engines harness probes it before its walks). Real TVs running test builds still reach production: not covered.
- 94d's split adds `WebOrder.adminSealKeyId`, `Voucher.lastUsedAt` and `closedAt` beyond the spec's table, and seals codes in production only with a production key.
