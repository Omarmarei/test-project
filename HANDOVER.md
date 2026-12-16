# Lablo IPTV: relay leg 654 opening prompt (leg 653, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #67 (98c1) is open and armed** at `9d7597c8` with 20 checks; the repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows where it is.
- **This handover's docs commit is on top, not pushed.** Push nothing before the merge. The worktree is otherwise clean.
- PR #66 (98b1) is merged and checked live; 98b1 is ticked. Lablo-docs is pushed and clean. No migration and no other deploy in this leg.

## Next, in order
1. **PR #67's merge notice:** bring the worktree up to date with main. Live check on lablo.net, read-only: `/v1/health` all up, `/buy/lost` answers 200, and `/privacy?lang=en` says a lost-code link works "for 24 hours". Then tick 98c1 in RELAY.md (line ~1346; its "Left" line), add the log row, and set F27, F28 and F29 to fixed in `Lablo-docs/security/audit-2026-12.md` (the two headings, F27's "Fix" line, row 98c1 of "The parts").
   - If a check fails: `engines` and the TV e2e see only the privacy text's one changed sentence (`packages/protocol/src/legal-*.ts`); everything else is `apps/web` and `apps/admin`.
2. **98d2's last look, after 06:00 UTC:** `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md`, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
3. **98c2, prices and refunds:** the list is in the audit file (`### 98c2`, three items), each pointing at a doubt in `Lablo-docs/security/map-2026-12/licence.md` (4, 5 and 6): read only those entries. Runs first, as tests against the local site (model: `Lablo-docs/security/runs/98c1-codes.web.test.ts`, copied to `apps/web/test/`, never committed there). Expect questions for Omar: a price rule is a product decision, so write them into `omar-checklist.md` §2 and go on.
4. Then 98e1, the website (audit file, `### 98e1`). 98b2 waits for Omar.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## For Omar
- **New: a test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). It ends by itself; nothing to do now.
- **`omar-checklist.md` §2, first item:** how long a TV may run without reaching lablo.net, two questions, answer like "1a 2a". 98b2 waits for it.
- **Also waiting there:** should an owner be able to change their Lablo code (a, b or c); Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); the database's plan (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered. (98c1 changes one sentence of the privacy text: the lost-code link's time, now 24 hours.)
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in PR #67
1. On Vercel a test purchase gives nothing unless `PAYMENTWALL_TEST_UNTIL` is set: a test sale without it looks like a payment that brought no licence (the log says `test purchases are closed`).
2. A lost-code link works for 24 hours instead of 60 minutes.
3. The watch no longer lists a household or a TV with no licence that counts, so wrong codes typed on an unlicensed TV raise no flag there (the code's own flag stays).
