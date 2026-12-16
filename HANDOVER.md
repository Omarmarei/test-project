# Lablo IPTV: relay leg 666 opening prompt (leg 665, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #75 (98f2) is open and armed** at `e4ce8231` with 20 checks (19 listed, `gate` makes 20); the watcher merges it on green. The repo is public until then. Nothing had failed at 08:54Z.
- **The branch has commits that are not pushed** (RELAY.md and this handover, docs only). Don't push them before #75 is merged, except together with a fix for it.
- Lablo-docs is pushed and clean. No migration.

## Next, in order
1. **When #75's notice says merged:**
   - bring the branch up to date with `origin/main`;
   - live look: the phone page on lablo.net/r answers, `/v1/health` is all up, the repo is private again;
   - `RELAY.md`, grep `PR #75`: tick 98f2, then 98f and 98;
   - `Lablo-docs/security/audit-2026-12.md`: "merged" on F45 to F48 and in the table's 98f2 row; commit and push there.
   - If it failed: read the failed job's log and fix that first.
2. **Step 99** (`RELAY.md`, grep `\[ \] 99`): two small TV pieces, one PR. 99b is small; 99a (the content policy) is the larger one.
3. **Then nothing is left that needs neither Omar nor a TV.** The plan's next item is the TV checks (41, 42, 66g, 67e, 69g, 79f, 80i, 81h, 96g5), "only when Omar says a TV is on". End that leg as needs-you with: the report (`Lablo-docs/security/report-2026-12.md`, Vercel's firewall steps first), its two questions, and whether the TV checks may start. The LG's address answered on the network on 2026-12-16 at 08:40Z; no check was run on it.

**This file, RELAY.md, commits, PR titles, test names, docs and comments say nothing about what the audit found:** say what the code now does. The rest goes into the audit file.

## For Omar
- **The security audit's report is ready:** `Lablo-docs/security/report-2026-12.md`, one page. It starts with Vercel's firewall steps (about 3 minutes), then Cloudflare's.
- **Two questions in it** (also `omar-checklist.md` §2, first entry); nothing waits on them:
  1. Cloudflare Workers Paid, US$5 a month: (a) before the beta, with Neon (recommended), (b) at the first sale.
  2. Should the TV ask "Did your own TV show this code?" when a backup code is typed: (a) no, keep the warning (recommended), (b) yes.
- **Before the beta:** remind him of Neon Launch (he said yes).
- **`omar-checklist.md` §2, still waiting:** one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item).
- **If Samsung refunds a sale by mistake:** make one code on `/batches` and send it to the buyer.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy, the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía", 98e1's words on the phone page (`mine.*`, `form.mine`, `sub.sent`), and 98f2's (`restore.own`, `backup.codeBody`, `remote.typeOn`, `remote.typePassword`).
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in PR #75
- A restore by a backup code no longer brings the family helpers: their owner links each phone again.
- Wrong PINs count across a start: a TV closed during the minute's wait still waits when it opens.
- A restored profile drops source and guide entries that don't read, and the next upload replaces the copy with that list.
