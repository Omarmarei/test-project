# Lablo IPTV: relay leg 648 opening prompt (leg 647, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **98d2 is live** (PR #62, merge `dd54e0fb`): health, a telemetry post (`stored`) and a pairing (201) checked on lablo.net. Ticked.
- **PR #63 (98d3: an address's use of the relay's day, a limit for each knocker, a knock's end) is open and armed** at `0cbbb0e4`, 20 checks, every CI job runs. The repo is public until the watcher has merged it. Push nothing until then, unless the PR needs a fix.
- After `0cbbb0e4` there are only local, unpushed docs commits (RELAY.md, this handover). Nothing is uncommitted. Lablo-docs is pushed and clean.
- The relay on relay.lablo.net still runs the code from before 98d3.

## When PR #63's notice comes
- **Merged:**
  1. `git fetch`, merge `origin/main` into the branch.
  2. The relay's deploy: `wrangler deploy` from `apps/relay` (runbook relay.md lines 196 and 221-231; no word needed, no migration, the secret is set already). Note the version id.
  3. Its live check on relay.lablo.net, with a small Node script: health; `POST /v1/rooms` (201), both seats joined and one binary frame of 40 bytes or more each way; a TV sitting at a door (`relayDoorName` of a random 16-byte key), 6 knocks from this PC: five 202, the sixth 429. Put a line about it in the runbook's "Checked on Cloudflare" (line 202).
  4. Tick 98d3 in RELAY.md (line 1350), log it, and in the audit file set its row in "The parts" to live and F14 and F15 to "fixed".
- **Failed:** read the failed job's log first. `helper-no-plaintext` and `relay-no-plaintext` can fail when `wrangler dev`'s local log store is late: every phone room missing at once is that, one room missing is a real finding.

## Next, in order
1. **98d4, the relay's second pass** (RELAY.md line 1355; F16 in `Lablo-docs/security/audit-2026-12.md` has what to measure first and the ways to choose from). Read `apps/relay/src/http.ts` (`joinRoom`, `sitAtDoor`, `knockOnDoor`), `room.ts` `connect`, `cap.ts` and `door.ts`. Measure before designing: `measure-relay.mts` and `hibernate-room.mts` in the run folder run on the local relay.
2. **98d2's last look:** after 06:00 UTC, `stored` in `JobRun('daily').counts` on production (read-only).
3. Then 98b (trial resets), as the audit file orders it.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Choices to keep or change
- An address has 20,000 units of the relay's day (5.5 hours of one phone remote in constant use), shared by every home behind that address. Raise `USE_PER_DAY` with Workers Paid.
- 30 new Lablo codes a day per address (new TVs have 100).

## For Omar
- **Waiting in `omar-checklist.md` §2:** Vercel's firewall rule for the website, and the same for the panel (new); Cloudflare's rule for the relay (new, with the clicks); the relay's plan, Free or Workers Paid (new, a or b); the database's plan (a or b); one look in the website's Vercel log.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and now whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
