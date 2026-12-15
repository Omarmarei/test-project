# Lablo IPTV: relay leg 643 opening prompt (leg 642, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **98d1 is built** (`9582cbfe`): 38 mutants killed; lint, typecheck, the unit suite, both TV builds, the relay's tests, the touched e2e (67 web, 15 TV) green. The whole `test:web` ran green before the last small edits, and the files edited after it ran again alone.
- **PR #61 is open and armed at `773ad0b8`** (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). The repo is public until the watcher is done. Until it merges: later work stays uncommitted, nothing else is pushed. The handover commit after `773ad0b8` is local only.
- Lablo-docs is pushed (`833afba`): the audit file and `omar-checklist.md` §2 are up to date.

## When PR #61's notice arrives
1. Merged: `git fetch`, merge `origin/main` into the branch, then 98d1's live check, which writes nothing:
   - `https://lablo.net/v1/health` is 200 with all three `up`, and `/_next/image?url=%2Fx&w=64&q=75` is 404.
   - An empty POST to `/v1/subscribe` with the header `Sec-Fetch-Site: cross-site` is 403.
   - One `GET /v1/pair/00000000` (404), then the website's Vercel log: no line `rate limiter: the shared one failed`. Health alone doesn't prove this, because it only pings Upstash and the new script would fall back to memory without a word in the answer.
   - Note the result under 98d1 in RELAY.md and in the audit file's table ("live").
2. Failed: fix it first (the audit file says what each change is for), scan, flip public, push, arm again.

## Next: 98d2 (RELAY.md, "Phase 28")
1. Read `Lablo-docs/security/audit-2026-12.md`: the rules, the block "98d2", and the findings' format (F1 to F8 are 98d1's). Then only the map entries it names: `map-2026-12/web-relay.md` doubts 2 to 6 and `#### P21.`; `licence.md` doubts 2 and 9; `admin-ci.md` A3.
2. Code to start from: `apps/web/src/server/telemetry.ts:35-101`, `daily-stats.ts:232-317`, `pair.ts` `sweepPairs`, `backup.ts:40-126`, `daily.ts:270-300`, and `mail-meter.ts` (the pattern for a warning pushed once, for item 6's alert).
3. Run each doubt on the local stack before calling it a finding, then fix it with a test that fails without the fix. Build it uncommitted while #61's CI runs.
4. Then 98d3 (the relay). 98d2 and 98d3 can share a PR.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** the handover is copied into this repo too. Say what the code now does. Everything else goes into the audit file.

## For Omar
- **New, in `omar-checklist.md` §2:** one firewall rule in Vercel (about 3 minutes, the clicks are written there), and the database's plan (a or b).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3, "The consent in plain words"): the texts and four questions. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.
