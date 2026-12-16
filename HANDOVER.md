# Lablo IPTV: relay leg 649 opening prompt (leg 648, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #63 (98d3) is merged** (`388659d6`); the website's deploy is healthy, the repo is private. No PR is open.
- **98d4 is built and committed, not pushed:** `01248101` (the code and its tests), `94d39400` (the load run and the plan). Nothing is uncommitted. Lablo-docs is pushed and clean.
- **Green in leg 648:** lint, typecheck, the unit suite (23,537), `test:relay` (25), `load:relay` (3), and a five-minute run on local workerd (`stall-room.mts` in the run folder: the room whose time counts ended by its alarm at a day of 100 units, the one that sleeps stayed open).
- **The relay on relay.lablo.net still runs the code from before 98d3.** It is deployed once, after 98d4's merge.

## Next, in order
1. **98d4's mutants:** the list is the run folder's `mutants-98d4.txt` (61, written before any run), the runner to copy is `mutants-98d3.py`. Three need a test first: 23 (exactly 256 KiB forwarded), 31 (a join while the time counts keeps the 5-minute look), 35 (a leave counts whole units of time).
2. **98d4's docs.** They still describe 98d3's count (a 10 s slice is 10 units; 5.5 hours; a worst day of 25%):
   - `docs/runbooks/relay.md`: lines 56-70 (the units), 118-130 (the table of limits), 150-170 (costs). Print them with `cut -c1-600`: the lines are long.
   - `docs/adr/ADR-017-realtime-relay.md`, "Abuse and load".
   - `docs/architecture.md`, from line 3778 (`countUse`, `RoomUse` without `slice`).
   - The numbers: 20 frames 1 unit; a join 4; an open 8; 1.04 s awake 1, only past 256 KiB forwarded without a sleep. A day: 20,000 units, 400,000 frames. A room's own share: 200 units. An address's worst day: 35% of the free one. Source for the billing rule: Cloudflare's Durable Objects pricing page, read 2026-12-16.
   - `Lablo-docs/omar-checklist.md` §2: the relay's plan question may quote the old numbers.
3. **98d4's PR**, title by what the code does. `apps/relay` only, so most jobs skip; every job still reports (20 checks). Then arm it.
4. **After its merge, the relay's deploy** (98d3 and 98d4): `wrangler deploy` from `apps/relay` (runbook relay.md lines 196 and 221-231; no word needed, no migration, the secret is set). Note the version id.
5. **Its live check on relay.lablo.net**, with a small Node script: health; `POST /v1/rooms` (201), both seats joined, one binary frame of 40 bytes or more each way; a join to a random room id closes with 4404 and one with another key on a held seat with 4409; a TV at a door (`relayDoorName` of a random 16-byte key), 6 knocks from this PC: five 202, the sixth 429. One line in the runbook's "Checked on Cloudflare" (line 202). Then tick 98d3 and 98d4 in RELAY.md (lines 1350 and 1355), log them, and in the audit file set both rows in "The parts" to live and F14, F15 and F16 to F19 to fixed.
6. **98d2's last look:** after 06:00 UTC, `stored` in `JobRun('daily').counts` on production (read-only). Tick 98d when 98d1 to 98d4 are done.
7. Then 98b (trial resets), as the audit file orders it.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Gotchas of this leg
- A room that is cut (`ctx.abort()`) may reach its other side as 1006 before the 4000: its retry gets 4404, which the clients take as the end already.
- `mutants-98d4.txt` 21 changes no result (a shortcut): drop it if it survives.
- Never grep `docs/architecture.md` for a common word: its lines are thousands of characters long.

## For Omar
- **Waiting in `omar-checklist.md` §2:** Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay (with the clicks); the relay's plan, Free or Workers Paid (a or b); the database's plan (a or b); one look in the website's Vercel log.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
