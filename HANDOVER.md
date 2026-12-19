# Lablo IPTV: relay leg 698, 103a1 done (PR #120 armed); next 103a2 (setup's source, form, file, loading on touch)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #119 (102e2 + 102e3) merged** as `74182791`, live check green, logged. 102e and Phase 102 ticked.
- **PR #120 open and armed** at `740464f0` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 103a1. Body: `<rd>/pr-103a1.md`. The repo stays public until the watcher merges.
- Local only: this handover commit (HANDOVER.md), not pushed.

## Do next
1. **When #120's notice comes:** merged → `git -C <wt> fetch`, merge `origin/main`, live check (health 200, repo private, both Vercel projects on the merge commit: `gh api repos/Omarmarei/test-project/commits/<sha>/statuses`), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 103a1 and a progress row. Failed → read the job log, fix on the PR head (`<rd>/fix-on-head.sh`), re-arm; nothing else committed meanwhile.
2. **103a2** (RELAY.md: grep `103a2.`; read 103a1's "Done" note just above it). Setup's screens already draw for touch: the TV's views under `.onboarding--touch` (`apps/tv/src/touch/touch-app.css`, `OnboardingApp`'s `touch` prop). 103a2 checks and fixes the source list, the form (`FormScreen` in `apps/tv/src/onboarding/OnboardingApp.tsx` ~375; on Android phones `ownKeyboard` is false, so fields take the system keyboard), loading/failed/done, and hides "Add it from your phone" on phones (`sourceRows(pairing, restore)` in onboarding-state.ts ~94; where `pairing` is passed in create-app.tsx ~2092). The M3U file on the phone needs a new shell bridge method (file picker, SAF) + a `platform-api` capability, read as a `FileFeed` like `apps/tv/src/pairing/pair-draft.ts` 16–43; `SourceDraft` `m3u-file` is form.ts 60–67. Bridge names must match on both sides (`bridge-wire.test.ts`). Extend `e2e/touch-setup.touch.ts` (helpers `open`, `pastTerms`, `fitsTouch`).
3. End each leg with `relay.py report … --next-step <step>`.

## Gotchas from this leg (also in memory `iptv-touch-app-103a`)
- touch-app.css rules need two or more classes (onboarding.css loads after it); the focus look is undone there, allowed only as `test/ui-tokens.test.ts` (`TOUCH_APP_CSS`) says.
- A TV's app.css must hold no touch CSS: build-tv.ts now fails it.

## For Omar (nothing blocks 103a2)
- Unchanged from leg 689's list (`next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2). The look question (§2 Android 3) is still open; the touch work follows look A.
