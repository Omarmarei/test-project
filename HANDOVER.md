# Lablo IPTV: relay leg 646 opening prompt (leg 645, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #62 (98d2: what a day keeps, and the warnings before a plan's limit) is open and armed** at `a65817d5`. No migration. The repo is public until the watcher has merged it.
- After `a65817d5` there are only local, unpushed handover commits (this file's copy, a RELAY.md row). Push nothing until PR #62 is merged, unless it needs a fix.
- 98d2 on this PC: lint, typecheck, unit suite (23,473), the panel's (251), 65 web e2e tests, 100 mutants killed. `build:tv` and the whole e2e are left to CI.
- Lablo-docs is pushed and clean (`c68340e`).

## When PR #62's notice comes
- **Merged:** `git fetch`, merge `origin/main` into the branch, then the live check on lablo.net: `GET /v1/health`, one `POST /v1/telemetry` with a small valid batch (200, `stored`), one `POST /v1/pair` (201). Tick 98d2 in RELAY.md (line 1345) with the date, set its row in the audit file's "The parts" to live, and change "fix written" to "fixed" in F9 to F12. The daily job's next run (06:00 UTC) should have `stored` in `JobRun('daily').counts`: a read-only look, on a later day if need be.
- **Failed:** read the failed job's log first. What could differ from this PC: the whole `e2e:web` shares the address 127.0.0.1 in the specs that don't send their own, and since 98d2 an address has 30 new Lablo codes and 100 new backups a day.

## Next, in order
1. **98d3, the relay** (RELAY.md, the line "98d3. The relay"). Its design, A to E, is in `Lablo-docs/security/audit-2026-12.md` under "98d3. The relay": read that part first. It was written from reading the code; nothing was run or built.
   - **Run the numbers first** on the local relay (`startRelay` in `apps/relay/test/relay-server.ts`): frames, awake time and rows for one address. The audit's rule: a finding needs a run.
   - **A** (an address's day): `apps/relay/src/room.ts` (300 lines), `cap.ts` (153), `limits.ts`, `worker.ts` 50-80, `fakes.ts`. To check on workerd: `serializeAttachment` survives hibernation, and what the TV and the phone show when a room ends early.
   - **B** (a knock's own limit): `door.ts` 93-112 and 142-152, `http.ts` 132-142.
   - **C** (the TV's side): `packages/data/src/helper-listener.ts` 160-185 (`knock`, `roomEvent`), its test beside it.
   - Then the tests, the mutants, `docs/runbooks/relay.md` ("The numbers", "What stops each abuse"), ADR-017's "Abuse and load", `pnpm test:relay` and `pnpm load:relay`, the PR, and the relay's own deploy (`wrangler deploy` from `apps/relay`, no word needed since 2026-12-12).
   - **D** is for Omar: the edge rule on relay.lablo.net (look up first what Cloudflare Free's one rule may use), the same one-address rule on the panel's Vercel project, and Workers Paid when the first strangers get the app. Write them into `omar-checklist.md` §2 with the clicks.
2. Then 98b (trial resets), as the audit file orders it.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Choices to keep or change
- 30 new Lablo codes a day per address (new TVs have 100). Raise it if sales show otherwise.
- Past a day's bound telemetry answers 429 until the next UTC day; the TV keeps its events.

## For Omar
- **Waiting in `omar-checklist.md` §2:** the firewall rule in Vercel, the database's plan (a or b), and (new) one look in the website's Vercel log, which is 98d1's last check.
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts and four questions. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
