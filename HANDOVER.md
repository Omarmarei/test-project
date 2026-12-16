# Lablo IPTV: relay leg 647 opening prompt (leg 646, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #62 (98d2: what a day keeps, and the warnings before a plan's limit) is open and armed** at `a65817d5`, still pending when leg 646 ended. The repo is public until the watcher has merged it. Push nothing until then, unless the PR needs a fix.
- After `a65817d5` there are only local, unpushed docs commits (handovers, RELAY.md rows).
- **98d3's code is in the worktree, green and not committed on purpose** (PR #62 is open). 17 files: 13 changed under `apps/relay` (`src/` and `test/`), new `apps/relay/src/use.ts` and `use.test.ts`, and `packages/data/src/helper-listener.ts` with its test. A copy is `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/98d3.patch`.
- Lablo-docs is pushed and clean.

## When PR #62's notice comes
- **Merged:** `git fetch`, merge `origin/main` into the branch (it doesn't touch 98d3's files), then the live check on lablo.net: `GET /v1/health`, one `POST /v1/telemetry` with a small valid batch (200, `stored`), one `POST /v1/pair` (201). Tick 98d2 in RELAY.md (line 1345) with the date, set its row in the audit file's "The parts" to live, and change "fix written" to "fixed" in F9 to F12. The daily job's next run (06:00 UTC) should have `stored` in `JobRun('daily').counts`: a read-only look, on a later day if need be. Then commit 98d3's files as `feat(relay): …`.
- **Failed:** read the failed job's log first. The whole `e2e:web` shares the address 127.0.0.1 in the specs that don't send their own, and since 98d2 an address has 30 new Lablo codes and 100 new backups a day.

## Next, in order
1. **Finish 98d3** (RELAY.md lines 1350-1352; the findings and the runs are F14 and F15 in `Lablo-docs/security/audit-2026-12.md`, the design is there under "98d3. The relay").
   - **What it does now:** a room counts its use of the plan's day and tells its address each 100 units (`use.ts`; `room.ts`, from `useNow` to `end`); an address has 20,000 units a UTC day (`cap.ts`, `AddressCore`); a door has a bucket for each knocker inside its own (`door.ts`, `knock` to `knocker`); the TV leaves a knocked room with no helper taken in it after 20 s (`helper-listener.ts`, `await` and `unwait`).
   - **Checked:** 179 unit tests of the relay, 25 of the listener, `pnpm test:relay` (23), typecheck, lint of the touched files. A room that sleeps between frames keeps its count on workerd (`hibernate-room.mts` in the run folder).
   - **Mutants:** write the list first, with `mutants-98d2.py` in the run folder as the pattern. Cover every bound (cap, day, report, knocker, door, 16 knockers), what is kept through hibernation (room and door), one telling at a time, a telling that fails, the day's change, and the listener's timer (taken, left, stopped). On workerd: the door without its attachment must fail the 12 s test.
   - **Then** `pnpm load:relay` and the whole `pnpm test`. A household of the load run must stay under the day.
   - **e2e it touches:** `e2e/helper-no-plaintext.spec.ts` and `e2e/phone-remote-api.spec.ts` (e2e:web).
   - **Docs:** runbook relay.md "The numbers" (lines 52-60), "What it never does" (`LABLO_RELAY_DAY_USE`, the second test relay), "What stops each abuse" (104-115), "What abuse could cost" (139-169); ADR-017 lines 216-231 (the guard, and what an address's object keeps: now the day's use until the UTC day ends) and 280-284 (the door); architecture.md from line 3769.
   - **The PR** (`--min-checks 20`), then the relay's own deploy: `wrangler deploy` from `apps/relay` (no word needed), and its live check on relay.lablo.net: health, one room with both seats and a frame each way, one door with a knock.
   - `measure-relay.mts` in the run folder repeats the runs of F14 on the local relay. Run it from `apps/relay`.
2. **98d3's part for Omar** (`omar-checklist.md` §2, with the clicks): the edge rule on relay.lablo.net (look up first which fields Cloudflare Free's one rate limiting rule may use), the one-address rule on the panel's Vercel project, and Workers Paid when the first strangers get the app. For his lawyer (§3): the relay keeps a count of an address's use under a keyed hash until the UTC day ends; the privacy text's "The phone remote" doesn't mention it.
3. Then 98b (trial resets), as the audit file orders it.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Choices to keep or change
- An address's 20,000 units a day are 5.5 hours of one phone remote in constant use. Raise `USE_PER_DAY` with Workers Paid.
- A room that ends by its day closes with 4000, as at its time: the TV says the session ended and offers "New code", which then says to wait. No client changed for it.
- 30 new Lablo codes a day per address (new TVs have 100). Past a day's bound telemetry answers 429 until the next UTC day; the TV keeps its events.

## For Omar
- **Waiting in `omar-checklist.md` §2:** the firewall rule in Vercel, the database's plan (a or b), and one look in the website's Vercel log, which is 98d1's last check.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts and four questions. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
