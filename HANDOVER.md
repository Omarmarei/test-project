# Lablo IPTV: relay leg 701, step 103a3 (PR #122 with 103a2b armed)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #122 (step 103a2b, an M3U file on the phone) is armed** at `e49d2aa7` (`--min-checks 24`), repo public for its CI. Body: `<rd>/pr-103a2b.md`. PR #121 (103a2a) merged as `38f27f97` in leg 700, live check done.
- Local only: this handover commit (HANDOVER.md), not pushed. Work tree otherwise clean.
- **When the PR #122 notice arrives:** merged → fetch, merge `origin/main`, live check (health 200, repo private, both Vercel statuses on the merge commit), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 103a2b in RELAY.md and a progress row. Failed → `gh run view --log-failed`, fix on the PR head (the local handover commit on top: `<rd>/fix-on-head.sh`, or `<rd>/fix-on-head2.sh` for two or more local commits; memory `relay-fix-under-local-handover`), scan, flip public, push, re-arm with the same command and `--number 122`.

## Do next
1. **103a3** (RELAY.md: grep `103a3.`; read 103a2a's and 103a2b's notes just above it for what touch setup has). Restore by code and the PIN at done on touch, text-fit for touch on setup's screens in ar/en/fr/es, and the phone's emulator walk (now also picks a file: 103a2b's emulator check was moved there). It is big: split it first (e.g. 103a3a restore by code + PIN at done, Playwright `touch` at 360 and 800, en-US and ar-SA; 103a3b text-fit; 103a3c the phone walk with the picker on CI's API 36 phone), write the split into the plan, commit nothing until #122 merges.
   - Where to look: `e2e/touch-setup.touch.ts` (the touch setup walk and the picker test, `waitForEvent('filechooser')`), `apps/tv/src/touch/touch-app.css`, `apps/tv/src/onboarding/OnboardingApp.tsx` (`touch` prop), the phone walk `tools/engines/src/android-walk.ts` (`androidWalkSteps(link, tv)`, leg 700) and `tools/engines/android-walk.ts`.
   - No phone emulator can start locally (D: 5.0 GB free, the phone AVD needs 7.2 GB): the walk's phone part is CI-only (`android-emulator (phone 36)`).

## Gotchas found this leg (not yet elsewhere)
- `pnpm build:tv` throws at the budget before writing `dist/tv/<platform>/main.js`, so dist keeps the last green build (a free baseline); memory `iptv-main-js-dev-module-polyfills` has the dump-and-diff method.
- Run the whole `pnpm test` before calling work green: leg 699's "unit tests pass" missed 137 failures (`__PLATFORM__` undefined; now set in test/vitest-setup.ts).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3, still open). New: freeing about 2.5 GB on D: would let the phone emulator start locally.
