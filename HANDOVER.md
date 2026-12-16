# Lablo IPTV: relay leg 645 opening prompt (leg 644, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- No PR is open, the repo is private. `origin/main` (with PR #61, 98d1) is in the branch.
- **98d2 is built and tested, not pushed:** `2f08bdfc` (the code) and `17a7f8e4` (a test for each rule, three small changes to the code). On it: lint and typecheck green; the whole `test:web` 828 passed; the whole `pnpm test` had one failure, the daily job's pinned limits in `daily.test.ts`, fixed since, and that file alone run again (18 passed).
- Lablo-docs is pushed and clean.
- 98d1's live check lacks one part: the website's Vercel log must hold no `rate limiter: the shared one failed`. This PC has no Vercel login, so it waits for Omar (it doesn't hold up the work).

## Next, in order
1. **The mutants, written and not run yet:** 100, about 70 of them against the database. In the background, with no outer `timeout` and no other test beside it (it edits the sources in place):
   `python -X utf8 -I "C:/Users/Omarm/.claude/relay/iptv-20261101-214120/mutants-98d2.py" "<worktree>" "<job tmp>/mut" > "<job tmp>/mut.log" 2>&1`
   - The controls run first, each must exit 0. Then read which check failed for every kill. P2 (`SKIP LOCKED` gone) is expected to end in the test's own time limit.
   - Read `git diff` after it: the sources must be as committed.
2. **The docs:** `RELAY.md`, "98d2. What is stored", "Left, in order" 2 to 4:
   - `docs/runbooks/web.md`: a section titled exactly "Near a plan's limit" (named by `callWarning` in `call-meter.ts` and `storedText` in `daily-pushes.ts`): what each push means, where to look, what to do. Also the daily job's new numbers (`DAILY_LIMITS` in `daily.ts`).
   - `docs/architecture.md` §3.2 "Retention": the day's bounds of telemetry and reports, and the trim at 300 MB.
   - `omar-checklist.md` §2 in Lablo-docs: Cloudflare's budget alert (the clicks are in the audit file, F13) and the Vercel log line above.
   - The privacy text's words on a pairing's file, against `sweepPairs` in `pair.ts`: the row goes first, and a file that won't go is left to the bucket's one-day rule for `pair/`.
3. The e2e specs the change touches (grep `e2e/` for telemetry, diag, backup, pair, household, sync; TV and web), then 98d3 (the relay: the audit file's "98d3. The relay", three lines, and the map entries it names). 98d2 and 98d3 can share one PR.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into `Lablo-docs/security/audit-2026-12.md`.

## Choices to keep or change
- 30 new Lablo codes a day per address (new TVs have 100): leg 644 kept it, since 30 new households a day behind one address need far more users than Lablo has. Raise it if sales show otherwise.
- Past a day's bound telemetry answers 429 until the next UTC day; the TV keeps its events.

## For Omar
- **To put into `omar-checklist.md` §2:** the two items under step 2 above.
- Waiting there already: the firewall rule in Vercel, and the database's plan (a or b).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts and four questions. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
