# Lablo IPTV: relay leg 642 opening prompt (leg 641, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **96z is merged (PR #60, `52b01655`), deployed and checked live** in English and Arabic. Step 96 is ticked; only 96g5 (`[needs TV]`) is open under it.
- **No PR is open.** The repo is private. `origin/main` is merged into the branch; the worktree is clean. The docs commits after it are only on the relay branch and go in with the next PR.
- **98a, the map, is done.** It is in `D:/Claude Code PlayGround/Lablo-docs/security/` (private, pushed): `audit-2026-12.md` (rules, severities, the work list, the findings: none yet) and `map-2026-12/` (`licence.md`, `web-relay.md`, `tv.md`, `admin-ci.md`, `plan-limits.md`).

## Next: 98d1 (RELAY.md, "Phase 28"; the parts are split there, 98d first)
1. Read `Lablo-docs/security/audit-2026-12.md` whole (about 135 lines). Its block "98d1" names the map entries to grep, the code lines to read and what I would try, in order.
2. Run each item of 98d1 on the local stack first (Docker's `lablo-web-*` are up; a test like `apps/web/test/*.web.test.ts` is the quickest harness). Write each result into the audit file's "Findings" in its format, then fix with a test that fails without the fix.
3. One PR for 98d1 to 98d3 unless it grows; arm it the usual way.
4. Then 98b, 98c1, 98c2, 98e1, 98e2, 98f1, 98f2, 98g, each from its block of the work list.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** the handover is copied into this repo too. Say what the code now does. Everything else goes into the audit file.

## For Omar
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (Lablo-docs `omar-checklist.md` §3, "The consent in plain words"): the texts, and four questions. A TV release is refused until they are answered.
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía". The French long description is 3,773 of Samsung's 4,000 characters.
- His older items: `git show bf94c12b:HANDOVER.md`.
