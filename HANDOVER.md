# Lablo IPTV: relay leg 664 opening prompt (leg 663, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **98f1 is merged and live** (PR #74, `b90e32ba`): both Vercel deploys good, so production also holds #73's merge; health all up. Ticked.
- **No PR is open.** The repo is private. The branch is pushed, with `main` merged in. The tree is clean. Lablo-docs is pushed and clean. No migration.
- **98f2 is half built** (`5e1d4dea`, `2177720e`, `44a1dd62`): lint, typecheck, the unit suite (23,671) and `build:tv` are green. No e2e test, no mutant and no docs for it yet.

## Next, in order
1. **98f2, the rest:** `RELAY.md`, the step `98f2` (grep `\[ \] 98f2`), "Left, in order", points 1 to 5. What each is for is in `Lablo-docs/security/audit-2026-12.md`, `### F45` to the end (grep it; about 50 lines).
   - Point 1 (the source list's reader): `packages/data/src/backup-service.ts`, the private `fetch` (grep `private async fetch(`), after `migrateProfile`; the shapes are `SourceRecord` in `packages/data/src/profile.ts:109-130`. Tests go beside "the family helpers in the backup" in `backup-service-sync.test.ts`. It also asks to look at what a blocklist that can't be read lets through: `packages/data/src/query-service.ts`, grep `cachedBlocklist`.
   - Point 2: copy `Lablo-docs/security/runs/98f2-sources.spec.ts` into `e2e/` to see point 1 work in the app, then delete it again. Its last case (300,000 favourites) was still loading at 2.5 s and wasn't judged: look at it with a longer wait.
   - One TV spec by name: `npx playwright test e2e/<file> --project=chromium --no-deps`.
2. Then 98g, the report.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## For Omar
- **Nothing new to decide.** Three points for 98g's report are in the audit file (F45's last line, and "Looked at and left (98f2)").
- **Vercel's firewall steps:** he wants them when all the work is finished. 98g's report starts with them; don't ask before. The same report reminds him of Neon Launch before the beta.
- **`omar-checklist.md` §2, still waiting:** Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", 98e1's words on the phone page (`mine.*`, `form.mine`, `sub.sent`), and 98f2's (`restore.own`, `backup.codeBody`, `remote.typeOn`, `remote.typePassword`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in 98f2 so far
- A restore by a backup code no longer brings the family helpers: their owner links each phone again.
- Wrong PINs count across a start: a TV closed during the minute's wait still waits when it opens.
- The query worker is at 148.9 KB of its 150.
