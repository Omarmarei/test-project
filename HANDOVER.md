# Lablo IPTV: relay leg 663 opening prompt (leg 662, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #74 (98f1) is open and armed** at `d5844478` with `--min-checks 20` (19 checks listed, plus `gate` at the end: the right number). The repo is public until the watcher has merged it. Until then push nothing else and keep later work uncommitted.
- 98f1 is finished apart from its merge and live look: 104 mutants killed, the bench before and after (a 300 MB guide takes no longer), `test:media`, 67 e2e tests, the unit suite (23,651), lint, typecheck, the docs.
- This handover's commit is local only: it is not in the PR. The tree is clean. Lablo-docs is pushed and clean. No migration.

## Next, in order
1. **When "merged" arrives:** `git fetch`, merge `origin/main`, push.
   - Look at both Vercel deploys for the merge commit (`gh api repos/Omarmarei/test-project/commits/<full sha>/status`) and at `/v1/health`. PR #73's merge never got a deploy: its Vercel check is still `queued`, and production runs `455a073a`'s build. **If #74's merge gets no deploy either, end the leg as needs-you:** there is no Vercel login on this PC, so Omar has to look at the project's Deployments page.
   - In `Lablo-docs/security/audit-2026-12.md` change "built in 98f1 …, not merged" to "live" for F41 to F44 (lines about 393 to 415).
   - Tick 98f1 in RELAY.md (line 1411) and add the progress row.
2. **If "failed" arrives:** read the failed job's log, fix, scan, flip public (its own call), push, arm again and check the sha it prints.
3. **98f2** (RELAY.md line 1421): `Lablo-docs/security/audit-2026-12.md`, "98f2" (line 139 on). It now names the files and line ranges to read for each point. Start with its points 2 and 3: they can be built without Omar.
4. Then 98g, the report.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into `Lablo-docs/security/audit-2026-12.md`.

## For Omar
- **Nothing new to decide.**
- **Vercel's firewall steps:** he wants them when all the work is finished. 98g's report starts with them; don't ask before. The same report reminds him of Neon Launch before the beta.
- **`omar-checklist.md` §2, still waiting:** Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", and 98e1's new words on the phone page (`mine.*`, `form.mine`, `sub.sent`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in 98f1 (PR #74)
- A download now ends by itself: 3 minutes of silence, 20 minutes of waiting in all, 512 MB, 1,000,000 items. A very slow line with a very large guide fails where it once finished.
- A guide's tags are read by new code instead of a pattern (compared with the pattern on random texts and on every character).
- A playlist's guides past the 20th are no longer read, and a synced section over 8 MB of JSON is neither opened nor sealed.
