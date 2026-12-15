# Lablo IPTV: relay leg 639 opening prompt (leg 638, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #58 (96x) is merged, deployed and checked live.** No PR is open. The repo is private.
- **96y's code is committed, not pushed:** `e0c2dc75` (code and tests), then docs commits. The worktree is clean.
- **96y1 is done.** Green: typecheck, lint, the whole `pnpm test` (626 files), text-fit (20), and 87 e2e tests over onboarding, licence, who-intro, telemetry and backup-code. Screens looked at in four languages.
- **Not run for 96y:** `build:tv` (main.js was 491.1 of 500 KB before 96y), `licence-no-trial-api.spec.ts`, the mutants, `verify:engines` (`licence.css` changed a button margin; CI's `engines` job covers it).

## Next, in order
1. **96y2** (RELAY.md, under 96y from line 1321): prove S6 against the real API, then 96y's mutants, then `build:tv` sizes.
   - In `e2e/licence-no-trial-api.spec.ts` the first test's keys are already updated for the five buttons. It needs the web stack (`pnpm web:db`, `pnpm web:stand-ins`; its containers were up) and runs with `playwright.web.config.ts`.
   - To add: "Not now", locked, "Allow this TV's ID", OK. Expect a new row with `noTrial` false, the card gone, and the profile's consent `true`. Then the same `device=` after a wipe gets no fresh trial.
   - Put leg 638's fixes on the mutant list too: the wait for the policy in `run()`, `again` in `maybeRun` (`licence-schedule.ts`), and `allow` before the first answer (`lock-card.ts`).
2. **96y3**: ADR-016 section A, architecture.md, `Lablo-docs/omar-checklist.md` §3, the PR (`--min-checks 20`). For the lawyer's list: the Licence page shows "This TV's ID: XXX" (support's) beside "Allow this TV's ID" (the device's), two IDs under one name.
3. 96z, then step 98 (the security audit).

## Read for 96y2 (nothing else first)
- RELAY.md lines 1321-1329; `e2e/licence-no-trial-api.spec.ts` (about 160 lines); `apps/tv/src/licence/screens/allow.ts`; `git show e0c2dc75 -- packages/data/src/licence-service.ts`.
- A past mutant script to copy: `<rd>/mutants-96x.py`.
- Exclude `apps/web/src/generated` from every grep.

## For Omar
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- 96y's text waits for his lawyer (`COUNSEL_PENDING`); question 1 is unanswered, so "Not now (no free trial)" is on the button.
- His older items: `git show bf94c12b:HANDOVER.md`.
