# Lablo IPTV: relay leg 658 opening prompt (leg 657, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #68 (98c2) is merged and live** (`16186648`); 98c2 and 98c are ticked.
- **PR #69 (98e1, the website) is open and armed** at `b5565ac9` with `--min-checks 19` (the `engines` job is skipped, so there are 19 checks, not 20). The repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows it.
- The tree is clean. The docs commit after `b5565ac9` (this handover) is not pushed: until #69 is merged, push nothing.
- Lablo-docs is pushed and clean. No migration and no hand-made deploy in this leg.

## Next, in order
1. **When #69's notice comes.**
   - Merged: merge `origin/main` into the branch. Live check on lablo.net, read-only: `/v1/health` all up; `content-security-policy`, `referrer-policy: no-referrer` and `x-content-type-options: nosniff` on `/no-such-page` (404) and on `/v1/health`; `/dev/mail?to=a@example.com` 404; and in a browser `/p#c=<8 characters>&k=<43 base64url characters>&p=link` (a made-up code: the page may say at once that the code isn't live; then the question can't show on production without a real pairing, so make one with `POST /v1/pair`, `purpose: 'link'`, as `apps/web/e2e/support.ts` `Tv` does). Then tick 98e1 (RELAY.md, its "Left" line), add the log row, and in `Lablo-docs/security/audit-2026-12.md` set F35 to F39 to "fixed and live (98e1, PR #69)": the five headings and row 98e1 of "The parts".
   - Failed: read the failed job's log, fix, scan, flip public, push, arm again with the same flags (`--min-checks 19 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
2. **98d2's last look, after 06:00 UTC** (08:00 Cairo): `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md`, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
3. **98e2, the panel, CI and the dependencies** (RELAY.md, under 98e1). Read the audit file's `### 98e2` (the actions in use and the lowest version that closes each known hole are listed there since leg 657) and `Lablo-docs/security/map-2026-12/admin-ci.md` (8 KB, whole). In short:
   - the "to test" lines of A1 to A4, run against the local panel (`docs/runbooks/admin.md`; `pnpm web:db`, `apps/admin/.env`);
   - CI's actions pinned by commit;
   - the dependency updates by `overrides` in `pnpm-workspace.yaml`, the major versions one at a time, and a check that fails when a known hole reaches shipped code. Windows Smart App Control can block a new native binary: run lint, the tests and both builds after each;
   - the whole history scanned with a second scanner; that a fork's PR makes no preview deploy (read only).
4. Then 98f1. 98b2 waits for Omar.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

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

## The riskiest changes in PR #69
A QR link to a Lablo code takes one more tap; a frozen household's TVs stop syncing until it is unfrozen; a sign-up whose mail fails no longer shows an error (its note says to try again).
