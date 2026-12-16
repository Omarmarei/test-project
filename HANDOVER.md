# Lablo IPTV: relay leg 652 opening prompt (leg 651, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #66 (98b1) is open and armed** at `a66779ab`; the repo is public until the watcher merges it. When this leg ended, 2 checks had passed, 15 were running and none had failed. `RELAY pr --run iptv-20261101-214120` shows where it is.
- **One docs commit on top, not pushed:** this handover. Push nothing before the merge. If the PR fails, its fix goes on top of that commit (docs only, so it may go along).
- **The relay is live with 98d3 and 98d4** (PR #65 merged as `e52c92ee`): version `a94718aa-cc56-4c79-b9f4-050476c35263` on relay.lablo.net, every line of its live check ok. To roll back: `c77467bc`.
- Lablo-docs is pushed and clean.

## Next, in order
1. **PR #66's merge notice:** bring the worktree up to date with main. It is TV code, so the live check is `https://lablo.net/v1/health` alone. Tick 98b1 in RELAY.md (line ~1340), log it, and set F23 to F25 in `Lablo-docs/security/audit-2026-12.md` to fixed (the headings say "fix written (98b1, leg 651)"; row 98b of "The parts" too).
   - If `engines` fails: the changed checks are `backup.codeUpload` and `backup.restoreCode` in `packages/data/src/check-backup.ts` (`codeProfile`).
2. **98d2's last look, after 06:00 UTC:** `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md` 1715-1785 says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
3. **98c1, codes and seats:** its list is in the audit file (grep `### 98c1`, 5 lines), which names the notes to read (`tv.md` and `licence.md` beside it, by doubt number). As 98b was done: the runs first, as tests against the local site, results and designs into the audit file, then the fixes with their own PR. Then 98c2.
4. **98b2 waits for Omar** (below).

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## For Omar
- **`omar-checklist.md` §2, first item:** how long a TV may run without reaching lablo.net, two questions, answer like "1a 2a". 98b2 waits for it.
- **Also waiting there:** Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); the database's plan (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in PR #66
1. A TV that never reached our server counts its trial by running time too, and its first start can move to an earlier day its clock reads.
2. Any time before 1 December 2026 reads as a clock that isn't set (`LICENCE_EPOCH_MS`).
3. After "Allow", a typed backup code is no longer kept on the TV; its next backup goes under the TV's own ID.
