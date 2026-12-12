# Lablo IPTV: relay leg 511 opening prompt (written 2026-12-13 by leg 510)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #24's CI runs** (the watcher makes it private after the merge or a failure).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #24 open and armed** (`feat(admin): TVs, countries, blocking and the abuse watch (step 94c)`), head `1d51cd7b`, `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. Its first run failed only in `admin` (`watch.admin.test.ts` seeded `Licence` through the id sequence and met desk.admin.test's fixed ids in CI's fresh database); `1d51cd7b` gives it ids 9501/9502; `test:admin` 122 green locally. `RELAY pr --run iptv-20261101-214120` shows the state.
- Commits this leg: `9a9e065e` (archive), `5e57f015` (backup-api e2e fix), `ba2622e0` (the admin walk's 6th test), `96f44174` (RELAY note), `1d51cd7b` (CI fix), plus this handover's commit.
- **Uncommitted on purpose (later work waits for the merge):** `RELAY.md` (81i's "Built (leg 510)" block; 42b's "Located (leg 510)" block), and **step 81i, green**: `apps/tv/src/startup/viewers-page.ts`, `viewers-page.test.ts`, `apps/tv/src/main.tsx`, `e2e/viewers-page.spec.ts`. Anything else in `git status` (beyond gitignored `artifacts/`) is not this leg's.

## Production (done this leg, no word needed)
Both migrations **applied 2026-12-12 UTC**: main `20261212130000_lablo_admin_tvs` 22:15:36, admin `20261212200000_watch_closed` 22:15:45 (`artifacts/510-tools/prod-migrate.sh`). Checked by `prod-94c.cjs … after`: all as planned (RELAY.md 94c6's "Done (leg 510)").

## Next, in order
1. **On PR #24's notice.** Failed: read the failed job's log (`gh api repos/Omarmarei/test-project/actions/jobs/<id>/logs`), fix, commit only the fix (scoped `git add`, leave 81i out), scan `origin/relay/iptv-20261101-214120..HEAD`, flip public alone, push, `RELAY pr` again. Merged: `git -C <wt> fetch` + merge `origin/main`, then the live check in RELAY.md 94c6 (grep `Live check after the merge`): the admin panel answers 403 without Access; `https://lablo.net/v1/health` 200; a read-only production query shows `Trial.lastCheckAt` written after the deploy (never send a made-up check). Tick 94c6 and 94c, a progress row for legs 509-511 (leg 510: 94c6's walk, migrations, PR #24, its CI fix; 81i built), commit.
2. **81i's PR** (its own): commit the four files (`fix(tv): "Set as kids" asks a source's login before the first PIN (step 81i)`), tick 81i (its "Built (leg 510)" block lists the paths, tests, mutants 3/3 and the green checks), scan, flip public, `gh pr create`, `RELAY pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. The e2e already ran green (`e2e/viewers-page.spec.ts -g "sets a viewer as kids"`, en+ar); after merging main, rerun `pnpm test` if main moved.
3. **42b** (RELAY.md line ~576; read its "Located (leg 510)" block first, then only the named lines). The 404 reaches the ladder as `network`/`timeout`, so it never counts as definitive; a new ladder per play forgets dead URLs.
4. Then 94d.

## Open items for Omar (carry forward)
- The UX pass's 9 questions (omar-checklist §2, top; none blocks anything before step 96).
- In §2: block and unblock a test TV of his own once 94c is merged (item 6 covers the abuse watch), and the counsel line for 94c6's legal text.
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks?
- Still open: the admin desk's optional Vercel values, a spare passkey; a legal retention rule against erasing licences; `LABLO_WEB_PRICES`, the Arabic `$US 24.99`, the Samsung follow-up ticket; step 42's 8 h soak and the 42a TV check; native reviews of fr/es (now also the new legal lines); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 511 is next.

## Choices to tell Omar in 94c's handover (none needs his word)
- Leg 508's: Close needs a fresh step-up and takes no reason; a used-code flag lists the code's holders; "Seat changes" = seats added in 30 days still seated + removals in 30 days; a redeem refused as `elsewhere` counts on the code.
- Leg 509's: the privacy text keeps countries 365 days after the last check from each, so the daily job also deletes a quiet TV's old countries; the TV ID line says it is "the start of the hash".
- Leg 510's (81i): with no source that keeps a login, "Set as kids" shows the check's "No login to check" dialog and the viewer stays adult (the file-only proof is UX pass F3, step 96e).
