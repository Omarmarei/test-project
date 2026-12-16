# Lablo IPTV: relay leg 651 opening prompt (leg 650, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #65 (98d4's second part) is open and armed** at `abbb29d9`; the repo is public until the watcher merges it. 11 checks had passed and none had failed when this leg ended; `web` and `engines` still ran. `RELAY pr --run iptv-20261101-214120` shows where it is.
- **One docs commit on top, not pushed:** RELAY.md and this handover. Push nothing before the merge. If the PR fails, its fix goes on top of that commit (docs only, so it may go along).
- **relay.lablo.net still runs the version from 2026-12-09** (`c77467bc`, the one to roll back to).
- Lablo-docs is pushed and clean (`83ca815`).

## Next, in order
1. **PR #65's merge notice:** bring the worktree up to date with main. If an automatic security review of the push shows up in the session, read its points against the code before the deploy (none came in leg 650).
2. **The relay's deploy** (98d3, 98d4): `pnpm --dir apps/relay exec wrangler deploy` (no migration, no word needed). Note the version id.
3. **Its live check:** `node "<run folder>/live-relay.mts" https://relay.lablo.net`: every line must say ok ("ended already, by the edge" after the text is fine too). Then one line in runbook relay.md "Checked on Cloudflare", tick 98d3 and 98d4 in RELAY.md, log them, and in `Lablo-docs/security/audit-2026-12.md` set both rows of "The parts" to live and F14 to F22 to fixed.
4. **98d2's last look:** after 06:00 UTC, `stored` in `JobRun('daily').counts` on production (read-only). Tick 98d when 98d1 to 98d4 are done.
5. **98b1, the fixes:** read F23, F24 and F25 in the audit file (grep `### F23`, read to `### F26`): each has its design, code lines and tests. Files:
   - `packages/data/src/licence-state.ts` (all, 177 lines) and `licence-service.ts` 503-606, 842-854;
   - `packages/data/src/profile.ts` 1275-1310 and `backup-service.ts` 475-515, 630-646;
   - tests: `licence-service.test.ts` 28-60 (make `T0` a real date first, and see all green), `licence-state.test.ts`, `backup-service-sync.test.ts` 1375-1450.
   - Docs: ADR-016 §E (lines 193-213) and architecture.md's backup part. Mutants, then `pnpm build:tv` and the touched e2e (`grep -l` for `restoreCode`, `licence-time`, `never-online` in `e2e/`). Then its PR.
   - To see the runs again: copy `Lablo-docs/security/runs/98b-tv.test.ts` to `packages/data/src/`, run it with `--disable-console-intercept`, and take it out again.
6. **98b2 waits for Omar** (below). Then 98c1: its list is under "98c1" in the audit file.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## For Omar
- **New, in `omar-checklist.md` §2 (first item):** how long a TV may run without reaching lablo.net, two questions, answer like "1a 2a". 98b2 waits for it.
- **Also waiting there:** Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); the database's plan (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
