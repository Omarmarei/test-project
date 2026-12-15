# Lablo IPTV: relay leg 638 opening prompt (leg 637, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #58 (96x, the phone)** was green and merging when this leg ended. `RELAY pr --run iptv-20261101-214120` shows it.
- **96y (consent, "Allow this TV's ID", the no-trial lock's words) is built, uncommitted** in the worktree (25 changed files, 5 new; copy in `<rd>/96y.patch`). Green: typecheck, lint, the whole `pnpm test` (626 files). Not run: `build:tv`, every e2e, text-fit, mutants. Nothing was looked at on a screen.
- The plan's notes are committed locally, not pushed.

## Next, in order
1. **PR #58.** Merged: `git fetch`, bring the worktree up to `origin/main` (the 96y changes are uncommitted: commit them once it is merged, then merge), live check (https://lablo.net/r, `/remote.webmanifest?lang=en`, `/v1/health`), tick 96x (RELAY.md line 1308), log row. Failed: fix it first, with 96y kept out of the commit.
2. **96y1** only (RELAY.md, under 96y from line 1321): its e2e, text-fit and screenshots. Then 96y2, 96y3, one leg each if needed.
3. 96z, then step 98 (the security audit).

## Read for 96y1 (nothing else first)
- `git diff apps/tv/src/onboarding apps/tv/src/i18n/en-onboarding.ts apps/tv/src/i18n/en-licence.ts`; `e2e/onboarding.spec.ts` lines 243-275; `e2e/licence-no-trial.spec.ts` lines 70-120; `e2e/text-fit.spec.ts` lines 325-332 and 1425-1445.
- Exclude `apps/web/src/generated` from every grep (`noTrial` alone printed about 80 lines of Prisma code).

## For Omar
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- 96y's text waits for his lawyer (`COUNSEL_PENDING`); question 1 is unanswered, so "Not now (no free trial)" is on the button.
- His older items: `git show bf94c12b:HANDOVER.md`.
