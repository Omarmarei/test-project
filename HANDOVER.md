# Lablo IPTV: relay leg 661 opening prompt (leg 660, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #71 (98c3) and PR #72 (98b2) are merged and live** (`d6d7362f`, `455a073a`); both live looks passed. 98b and 98c are ticked.
- **PR #73 (vitest 4.1.12, 98e2's rest) is open and armed** at `d4daa287` with `--min-checks 20` (a full run: `admin` and `relay` run too). The repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows it. 98e2 and 98e are ticked already.
- The tree is clean. The docs commit after `d4daa287` (this handover) is not pushed: until #73 is merged, push nothing and keep later work uncommitted.
- Lablo-docs is pushed and clean. No migration and no hand-made deploy in this leg. No patch waits in the run folder.

## Next, in order
1. **When #73's notice comes.**
   - Merged: merge `origin/main` into the branch (then `pnpm install --frozen-lockfile` if the lockfile moved). Live look: `/v1/health` all up, both Vercel deploys good (`commits/<merge sha>/status`). Write one line under 98e2 in RELAY.md.
   - Failed: read the failed job's log. A suite that fails on vitest 4 only in CI: run that suite alone first (`test:relay` failed once here under load and passes alone, 26 of 26). Fix, scan, flip public, push, arm again: `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **98d2's last look, after 07:00 UTC** (09:00 Cairo; the cron runs within the hour from 06:00): `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md`, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
3. **98f1, lists, guides and servers** (RELAY.md line 1409). Not started; nothing was run. Read in `Lablo-docs/security/`:
   - `audit-2026-12.md` lines 23–38 (the rules, the severities) and 136–137 (the work list);
   - `map-2026-12/tv.md` lines 253–298 (T29 to T35) and the four doubts it names: lines 420, 421, 428, 429.
   - Write the runs as tests in `Lablo-docs/security/runs/` (copy them into `packages/*/src` to run them, never commit them there); results go into the audit file as F41 and on. Then the fixes in one PR, with a full mutation list.
4. Then 98f2 (same file, lines 139–140), then 98g.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into `Lablo-docs/security/audit-2026-12.md`.

## For Omar
- **Nothing new to decide.** What he asked for on 2026-12-16 ("max free is trial period") is in: where nothing locks, a TV runs 42 days from its last contact with lablo.net, then shows that Lablo needs the internet; one connection lifts it.
- **Vercel's firewall steps:** he wants them when all the work is finished. 98g's report starts with them; don't ask before. The same report reminds him of Neon Launch before the beta.
- **`omar-checklist.md` §2, still waiting:** Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", and 98e1's new words on the phone page (`mine.*`, `form.mine`, `sub.sent`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes that went in
- **PR #72:** a TV where nothing locks can now show the lock card after 42 days with no contact; a fetched config can start one more licence check, at most once a fetch, and only while that card shows; the licence worker keeps one more record (`licence.contact`).
- **PR #73:** the test runner's major version; `core`'s shipped code is now refused newer built-ins and Node's names at typecheck. Both TV builds are the same to the byte.
