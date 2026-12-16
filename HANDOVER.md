# Lablo IPTV: relay leg 656 opening prompt (leg 655, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #68 (98c2) is open and armed** at `dedf0a45`, with all its flags; the repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows it.
- The worktree is clean. The only commit not pushed is this handover's (docs; it also holds leg 655's log row). Until #68 is merged, push nothing and keep new work uncommitted.
- PR #67 (98c1) is live and ticked. Lablo-docs is pushed and clean. No migration and no other deploy in this leg.

## Next, in order
1. **When #68's notice comes.**
   - Merged: merge `origin/main` into the branch. Live check on lablo.net, read-only: `/v1/health` all up, the deploy status good, `/buy` 404 (nothing is sold yet). Then tick 98c2 (RELAY.md line 1353, its "Left" line 1359), and 98c (line 1345) if its text says nothing else is open; add the log row. In `Lablo-docs/security/audit-2026-12.md` set F31, F32 and F33 to "fixed and live (98c2, PR #68)": the three headings and row 98c2 of "The parts".
   - Failed: read the failed job's log, fix, scan, flip public, push, arm again (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
2. **98d2's last look, after 06:00 UTC** (08:00 Cairo): `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md` line 1776, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
3. **98e1, the website** (RELAY.md line 1382). Read the audit file's "Rules" and `### 98e1` (line 122), then `Lablo-docs/security/map-2026-12/web-relay.md` lines 380–390 (P28) and 594–615 (doubts 8, 11, 12). Runs go on the local stack first; a finding needs a run. The run files of earlier parts are models: `Lablo-docs/security/runs/`.
4. 98b2 waits for Omar.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Seen once, not looked into
- lablo.net's `/buy` answered 200 on the first call after a quiet spell, then 404 on every call since (404 is right while nothing is sold). Perhaps a cold start that had begun to stream.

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
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in PR #68
1. A payment under two-thirds of its country's price in the book gives no licence and becomes a payment issue with a push. A buyer whose country our server reads differently from Paymentwall could be refused; support then applies it by hand.
2. The QR's page and order show the TV's country's price, even when the phone is in another country.
3. The reports count a Samsung sale under its store's country, not the country of the TV's address.
