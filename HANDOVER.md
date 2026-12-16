# Lablo IPTV: relay leg 665 opening prompt (leg 664, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **No PR is open.** The repo is private. The branch is pushed, the tree is clean. Lablo-docs is pushed and clean. No migration.
- **98f2's code and tests are done** (`5e1d4dea`, `2177720e`, `44a1dd62`, `d4185432`, `f999c8e3`, `30c19149`). Green in leg 664: lint, typecheck, the unit suite (23,703), `build:tv`, every touched e2e spec (TV and web), 46 mutants. Nothing in the code changed after that run.

## Next, in order
1. **98f2, the docs:** `RELAY.md`, grep `\[ \] 98f2`, "Left, in order". What the code now does is in the three "Built in" lists there; places to edit:
   - `docs/adr/ADR-017*` lines 268 to 272 (the backup) and 301 (the door);
   - `docs/architecture.md`: the PIN in step 38's part, the typed code near line 3161, the helpers near 3814, and the backup's restore in §3.3 B (`restoredDoc`: what a restored document keeps);
   - the test counts, where the docs give them.
2. **98f2's PR:** secrets scan, flip public, `gh pr create`, arm with `--min-checks 20` (CLAUDE.md, "Definition of done" item 2). After the merge: the phone page on lablo.net/r answers, `/v1/health` is up; then tick 98f2 and put "merged" in the audit file's F45 to F48.
3. **98g, the report** (`RELAY.md`, grep `\[ \] 98g`). Its material is `Lablo-docs/security/audit-2026-12.md`; three points for it are in F45's last line and in "Looked at and left (98f2)".

**This file, RELAY.md, commits, PR titles, test names, docs and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## For Omar
- **Nothing new to decide.**
- **Vercel's firewall steps:** he wants them when all the work is finished. 98g's report starts with them; don't ask before. The same report reminds him of Neon Launch before the beta.
- **`omar-checklist.md` §2, still waiting:** Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", 98e1's words on the phone page (`mine.*`, `form.mine`, `sub.sent`), and 98f2's (`restore.own`, `backup.codeBody`, `remote.typeOn`, `remote.typePassword`).
- **Seen on the way, not planned:** on an Arabic TV the backup code's field opens the app's keyboard on its Arabic page, though the code is Latin letters and digits (`startLayout` in `packages/ui/src/focus/keyboard-layouts.ts`). Small; a candidate for the next UI step.
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in 98f2
- A restore by a backup code no longer brings the family helpers: their owner links each phone again.
- Wrong PINs count across a start: a TV closed during the minute's wait still waits when it opens.
- A restored profile drops source and guide entries that don't read, and the next upload replaces the copy with that list.
- The query worker is at 148.9 KB of its 150.
