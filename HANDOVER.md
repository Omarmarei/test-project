# Lablo IPTV: relay leg 657 opening prompt (leg 656, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #68 (98c2) is open and armed** at `dedf0a45`, with all its flags. At 04:18 UTC all its checks had passed but the two `web` jobs, still running. The repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows it.
- **98e1 is built and not committed: 17 changed files under `apps/web`** (`next.config.ts`, `src/app/v1/subscribe/route.ts`, `src/phone/` x6, `src/server/{dev-mail,subscribe,sync}.ts`, `test/` x6). They are green, and wait only because #68 was open. A copy is `98e1.patch` in the run folder (`git apply` it if the tree is ever clean).
- Docs commits not pushed: leg 655's handover, 98e1's entry in RELAY.md (`0209a13f`), and this handover. Until #68 is merged, push nothing.
- Lablo-docs is pushed and clean. No migration and no deploy in this leg.

## Next, in order
1. **When #68's notice comes.**
   - Merged: merge `origin/main` into the branch (the 17 files stay as they are; #68 touched none of them). Live check on lablo.net, read-only: `/v1/health` all up, the deploy status good, `/buy` 404 (nothing is sold yet). Then tick 98c2 (RELAY.md line 1353, its "Left" line 1359), and 98c (line 1345) if its text says nothing else is open; add the log row. In `Lablo-docs/security/audit-2026-12.md` set F31, F32 and F33 to "fixed and live (98c2, PR #68)": the three headings and row 98c2 of "The parts".
   - Failed: read the failed job's log, fix, scan, flip public, push, arm again (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). Only the fix goes into the commit, not 98e1's files.
2. **98e1, the rest** (RELAY.md lines 1382–1397: what is built, and what is left in order). Read that and the audit file from line 349 to the end of "98e1. The website, what is left" (line 381 on); `git diff` shows the code. In short: three tests for routes, the second look at the tests named there, the raw-HTML test, the web e2e, mutants, docs, PR.
   - Not run yet with these changes: `pnpm test`, `pnpm test:web` and the e2e as a whole. Only the touched test files ran.
   - The link form's e2e in `phone.spec.ts` (line 501) fails until it answers the new question; `subscribe.spec.ts` may fail until it polls for its mail.
   - Look at the two new views (the question, and "No") in en and ar before the PR.
3. **98d2's last look, after 06:00 UTC** (08:00 Cairo): `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md` line 1776, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
4. **98e2, the panel, CI and the dependencies** (RELAY.md, under 98e1; the audit file's `### 98e2`). 98b2 waits for Omar.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Seen once, not looked into
- lablo.net's `/buy` answered 200 on the first call after a quiet spell, then 404 on every call since (404 is right while nothing is sold; leg 656 saw 404). Perhaps a cold start that had begun to stream.

## For Omar
- **`omar-checklist.md` §2, waiting:**
  - when Samsung refunds a buyer, should the licence end by itself (a, recommended) or wait for his Refund button as now (b)?
  - how long a TV may run without reaching lablo.net (two questions, answer like "1a 2a"; 98b2 waits for it);
  - should an owner be able to change their Lablo code (a, b or c);
  - Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); the database's plan (a or b); one look in the website's Vercel log;
  - 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", and 98e1's new words on the phone page (`mine.*`, `form.mine`, `sub.sent`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes
- **In PR #68:** a payment under two-thirds of its country's price gives no licence and becomes a payment issue with a push; the QR's page and order show the TV's country's price, even when the phone is elsewhere; the reports count a Samsung sale under its store's country.
- **In 98e1, for its PR:** a QR link to a Lablo code takes one more tap; a frozen household's TVs stop syncing until it is unfrozen; a sign-up whose mail fails no longer shows an error.
