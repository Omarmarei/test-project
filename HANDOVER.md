# Lablo IPTV: relay leg 644 opening prompt (leg 643, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #61 (98d1) is merged** (`6dc23a99`) and deployed; `origin/main` is merged into the branch. No PR is open and the repo is private.
- **98d1's live check: 4 of 5 parts pass** (health 200 with all three `up`; `/_next/image` 404; a cross-site post to `/v1/subscribe` 403; `GET /v1/pair/00000000` 404, asked on 2026-12-16 just after 02:08 Cairo). **Not done:** the website's Vercel log must hold no line `rate limiter: the shared one failed` from then on. There is no `vercel` command on the PATH.
- **98d2 is half done** (`2f08bdfc`, local, not pushed): the code is built, the existing tests are updated. Before the commit: `pnpm test` 23,448 passed, typecheck and lint green. The whole `test:web` had one failure left, a fixture in `licence.web.test.ts`; that file passed alone after its fix, and the whole suite was not run again.
- Lablo-docs is pushed (`6d96cd2`): the audit file holds 98d2's findings F9 to F13 with their runs.

## Next, in order
1. The log line of the live check, then write "live" for 98d1 in the audit file's table and under 98d1 in RELAY.md.
2. **98d2's rest:** the list is in RELAY.md under "98d2. What is stored" (new tests, a full day's timing, mutants, runbook, checklist). No test exists yet for the new rules.
   - Read whole, they are short (all in `apps/web/src/server/`): `day-room.ts`, `sweep.ts`, `call-meter.ts`, `warn-once.ts`, `stored.ts`. Then `git show 2f08bdfc -- apps/web/src/server` for the rest.
   - Test helpers to extend: `telemetry.web.test.ts:27-100` (`deps`, `room`, `post`), `backup.web.test.ts:40-122`, `diag.web.test.ts:60-126`, `licence-household.web.test.ts:97-125` (`create`, `join`, `call` takes an `ip`), `daily-pushes.web.test.ts:20-87`, `layered-rate-limiter.test.ts:1-45`.
   - Two warnings name a runbook title that doesn't exist yet: `docs/runbooks/web.md`, "Near a plan's limit".
3. Then the e2e specs the change touches, and 98d3 (the relay; the audit file's block "98d3"). Both can share one PR.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## Choices this leg made, to check while testing
- Past a day's bound, telemetry answers 429 until the next UTC day, since the TV keeps its events on a 429.
- A pairing's row goes before its file; a file that won't go is left to the bucket's one-day rule for `pair/`. The privacy text's words on that file were not compared with this: look before the PR.
- 30 new Lablo codes a day per address, where new TVs have 100: a shared mobile address might reach it. Raise it if that seems likely.
- The call meter counts low on quiet days (an instance that ends loses up to 199 calls); it is there for floods.

## For Omar
- **New, to put into `omar-checklist.md` §2:** Cloudflare's budget alert (the clicks are in the audit file, F13).
- Waiting there already: the firewall rule in Vercel, and the database's plan (a or b).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts and four questions. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
