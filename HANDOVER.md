# Lablo IPTV: relay leg 660 opening prompt (leg 659, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #70 (98e2) is merged and live** (`2af2f073`); its live look passed. Only vitest 4 is left of 98e2.
- **PR #71 (98c3) is open and armed** at `82a4611b` with `--min-checks 19` (no TV build, so `engines` is skipped). The repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows it.
- The tree is clean. The docs commit after `82a4611b` (this handover) is not pushed: until #71 is merged, push nothing and keep later work uncommitted.
- Lablo-docs is pushed and clean. No migration and no hand-made deploy in this leg.
- Two patches wait in the run folder, not applied: `98b2-part.patch` (it applies on this branch) and `98e2-vitest4.patch`.

## Next, in order
1. **When #71's notice comes.**
   - Merged: merge `origin/main` into the branch. Live look: `/v1/health` all up, both Vercel deploys good (`commits/<merge sha>/status`), joudy.lablo.net answers Cloudflare's login. Write it under 98c3 in RELAY.md (it is ticked already).
   - Failed: read the failed job's log, fix, scan, flip public, push, arm again: `--min-checks 19 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **98d2's last look, after 07:00 UTC** (09:00 Cairo; the cron runs within the hour from 06:00): `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md`, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
3. **98b2, finish it** (RELAY.md, under 98b: "Left, in order"). Read the audit file's F26 first, "Found in leg 659" above all: a config fetched in this run counts as contact, not only a licence answer. Then:
   - `git apply` the patch: `notLocking` in `packages/data/src/licence-state.ts`, and its unit tests. Its one red test is the test's own mistake (`pass(30 * DAY)` is already `over` at `HOLDS - 1`).
   - The contact's path: `packages/data/src/config-service.ts` lines 35–60 (`ConfigResult.status`), `apps/tv/src/licence/licence-schedule.ts` lines 268–293 and 385–420 (`policyKey`, `licencePolicyOf`, the run's request), `packages/data/src/licence-service.ts` lines 497–612 (`run`, `result`), `apps/tv/src/main.tsx` lines 290–311.
   - e2e: `e2e/licence-never-online.spec.ts` lines 137–160, `e2e/licence-time.spec.ts` lines 396–445 (must pass unchanged).
   - Licence code: the full mutation list.
4. **98e2's rest, vitest 4.1.12** (RELAY.md, 98e2's "Left"): apply the patch, name Node's types in `packages/platform-webos/tsconfig.json`, run `test:relay` alone and read its one failure, then every suite, media included. A PR of its own. Then tick 98e2 and 98e.
5. Then 98f1, 98f2, 98g.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into `Lablo-docs/security/audit-2026-12.md`.

## For Omar
- **Nothing new to decide.** Samsung refunds now end the licence by themselves, as he asked; he still gets the push. If Samsung refunds one by mistake: make one code on `/batches` and send it to the buyer.
- **Vercel's firewall steps:** he wants them when all the work is finished. 98g's report starts with them; don't ask before. The same report reminds him of Neon Launch before the beta.
- **`omar-checklist.md` §2, still waiting:** Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", and 98e1's new words on the phone page (`mine.*`, `form.mine`, `sub.sent`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in PR #71
The daily job now ends a licence by itself when Samsung's list says the sale is cancelled (nothing is sold yet; each one leaves an issue row, so it can be undone); the panel's red list loses one kind; a payment's earlier `blocked` issue becomes `samsung_cancelled` when Samsung cancels it.
