# Lablo IPTV: relay leg 702, step 103a3c (PR #124 with 103a3b armed)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #124 (step 103a3b, setup's text fits a phone at the largest font size) is armed** at `2ebf193a` (`--min-checks 22`), repo public for its CI. Body: `<rd>/pr-103a3b.md`.
- Leg 701 also merged PR #122 (103a2b, `6608b99a`) and PR #123 (103a3a, restore by code and the PIN at done by taps, `c36a947a`), live checks done (health 200, both Vercel green, repo private, repo watch nothing new).
- Local only: this handover commit (HANDOVER.md), not pushed. Work tree otherwise clean.
- **When the PR #124 notice arrives:** merged → fetch, merge `origin/main`, live check (health 200, repo private, both Vercel statuses on the merge commit), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 103a3b in RELAY.md and a progress row. Failed → `gh run view --log-failed`, fix on the PR head (local handover commit on top: `<rd>/fix-on-head.sh`; memory `relay-fix-under-local-handover`), scan, flip public, push, re-arm with the same command and `--number 124`.

## Do next
1. **103a3c** (RELAY.md: grep `103a3c.`): the phone's emulator walk of setup by taps (`adb shell input tap` on the screens' boxes) to done, then a file pushed to Downloads and picked in DocumentsUI (`uiautomator dump` + taps), the list loaded. CI-only (`android-emulator (phone 36)`): no phone AVD starts locally (D: has too little space). Start from `tools/engines/src/android-walk.ts` (`androidWalkSteps(link, tv)`) and `tools/engines/android-walk.ts`; the touch tests' tap order is in `e2e/touch-setup.touch.ts` (`toSources`, the file test). Commit nothing until #124 merges.
2. Then 103b (Tabs and Live).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3, still open). Freeing about 2.5 GB on D: would let the phone emulator start locally.
- Noted for 103l (words): the PIN pad's "Use the number keys, or pick the digits" speaks of a remote on a phone.
