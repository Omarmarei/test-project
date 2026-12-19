# Lablo IPTV: relay leg 699, 103a2a done (PR #121 armed); next 103a2b (an M3U file on the phone)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #120 (103a1) merged** as `69eeee0e`, live check green (health 200, Vercel both green, repo private), logged.
- **PR #121 open and armed** at `fc8caa36` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 103a2a. Body: `<rd>/pr-103a2a.md`. The repo stays public until the watcher merges.
- Local only: this handover commit (HANDOVER.md), not pushed.

## Do next
1. **When #121's notice comes:** merged → `git -C <wt> fetch`, merge `origin/main`, live check (health 200, repo private, both Vercel projects on the merge commit: `gh api repos/Omarmarei/test-project/commits/<sha>/statuses`), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 103a2a and a progress row. Failed → read the job log, fix on the PR head (`<rd>/fix-on-head.sh`), re-arm; nothing else committed meanwhile.
2. **103a2b** (RELAY.md: grep `103a2b.`; 103a2a's "Done" note is just above it). An M3U file from the phone: a bridge method in `packages/platform-android/src/shell.ts` + `MainActivity.kt`'s `Bridge` (names must match: `bridge-wire.test.ts`), SAF `ACTION_OPEN_DOCUMENT`; an optional `platform-api` capability (`packages/platform-api/src/index.ts`, beside `TouchScreen` ~323–350); read as a `FileFeed` like `apps/tv/src/pairing/pair-draft.ts` 16–43 (`SourceDraft` `m3u-file`: `apps/tv/src/onboarding/form.ts` 60–67). One idea to weigh: the shell serves the picked file at a page-local URL via `shouldInterceptRequest`, so the page streams it with `fetch` (no big strings over the bridge). A source row "A file on this phone" where the capability is (`sourceRows` in onboarding-state.ts ~94; the row's words cost main.js only if in en.ts's main part: Samsung main.js is at 499.8 KB, see memory `iptv-main-room-from-words`). The desktop loop needs a fake (`apps/tv/src/dev/dev-touch.ts`). Extend `e2e/touch-setup.touch.ts` (helpers `open`, `toSources`, `typeByTouch`, `fitsTouch`); Kotlin test; emulator check (memory `iptv-android-build-101a`).
3. Then 103a3 (restore by code, PIN at done, text-fit, emulator walk). End each leg with `relay.py report … --next-step <step>`.

## For Omar (nothing blocks 103a2b)
- Unchanged from leg 689's list (`next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2). The look question (§2 Android 3) is still open; the touch work follows look A.
