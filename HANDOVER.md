# Lablo IPTV: relay leg 513 opening prompt (written 2026-12-13 by leg 512)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #26's CI runs** (the watcher makes it private after the merge or a failure).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #25 (81i) merged** `01141a55` at 01:24 Cairo, checked live (Vercel `success` on both projects, health 200). Its text-fit failure was a real-clock test bug, fixed in `723b5379`.
- **PR #26 open and armed** (42b: `fix(player): a stream the provider lost ends its retries`), head `777fecf3`, `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. `RELAY pr --run iptv-20261101-214120` shows the state.
- Local commits after it, not pushed: this handover's commit (the handover doc). `git status` should be clean apart from gitignored `artifacts/`.

## Next, in order
1. **On PR #26's notice.** Failed: read the failed job's log (`gh run view <id> --log-failed`), fix, commit only the fix, scan `node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`, flip public alone, push, `RELAY pr` again. Merged: `git -C <wt> fetch` + merge `origin/main`; 42b's live check = Vercel status success on the merge commit and health 200 (the TV change ships with the store build; the Samsung's request count is checked on the TV later); add a progress row.
2. **95h, before 94d** (RELAY.md line 3636, one paragraph). Each CI run's test TV builds call `https://lablo.net` and write production `Trial` + `TvCountry` rows (36 in PR #25's run). That pollution grows with every PR, so 95h comes first. Where the base comes from: `tools/build/src/bundle.ts`, `apps/tv/src/data/params.ts`, `apps/tv/src/main.tsx` (grep `lablo.net` / `API_BASE`). Route it in every Playwright project and in the engines harness (`tools/engines/src`), add a test that fails on any request to lablo.net, then after the PR's CI run `node <wt>/artifacts/511-tools/prod-lastcheck.cjs "D:/My Secrets/Lablo/production.env" "<wt>" <PR's first CI time ISO>` (read-only): `since_deploy` must not grow. Its timestamps print 2 h early (see memory). Erasing the existing test rows needs Omar's word: put it in omar-checklist §2 with the read-only counts.
3. **94d. Activation codes** (RELAY.md line 4233; spec `docs/design/admin-panel.md` §4 "Activation codes", line 167). 3 legs: split it into parts first, as 94c was split.

## Open items for Omar (carry forward)
- New (leg 512): whether to erase the test `Trial`/`TvCountry` rows that CI has written to production (a production data write: show the SQL and counts first). All 36 rows with a check are test builds (34 US, 2 EG); the other 550 have no check yet, and how many of them are tests is unknown.
- Earlier answer (leg 511): admin work = 94d 3, 94e 3-4, 94f 3-4, 94g 3-4, 94h 2-3 = 14-18 legs; 94a also waits on his Vercel setup and the live login check.
- The UX pass's 9 questions (omar-checklist §2, top); block/unblock a test TV of his own; the counsel line for 94c6's legal text; whether the 55" Samsung replaces the 32" for Samsung checks.
- Still open: admin desk's optional Vercel values, a spare passkey; the retention rule against erasing licences; `LABLO_WEB_PRICES`, the Arabic `$US 24.99`, the Samsung follow-up ticket; step 42's 8 h soak and the 42a TV check; native reviews of fr/es (and 42b's `player.provider.gone` lines); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 513 is next.

## Choices to tell Omar (none needs his word)
- 42b: after an engine failure before the first frame, one status check (a GET aborted at the headers). Only 404 and 410 end the play: a 403 could be our own connection still counted on a one-connection account. Gone URLs are remembered for the app's run (max 50) and asked again before each later play, so a channel that comes back plays. Side effect, not changed: on a provider whose catch-up lag is a whole number of minutes, a step back asked within a second of the minute's turn now goes live with the hint (the refusal is faster than the old retries).
- text-fit's prayer walk now sets the alert on a prayer that can't come due mid-walk (Isha unless the clock is near it, then Maghrib).
