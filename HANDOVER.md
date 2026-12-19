# Lablo IPTV: relay leg 706, PR #128 (step 103b2) open, then 103b3 (tablets: two panes)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #127 (103b1) merged** as `fc9f53a4`; live check done (health 200, both Vercel green, repo private, repo watch nothing new).
- **PR #128 (step 103b2, the Live tab on a phone) is armed** at `1b90ac3d` with `--min-checks 24`. Body: `<rd>/pr-103b2.md`. The repo is public while its CI runs; the watcher makes it private after the merge.
- Local, not pushed: this handover commit (HANDOVER.md). Push it with the next PR.

## When PR #128's notice arrives
- **Merged:** fetch, merge `origin/main`, live check (health, Vercel statuses on the merge commit, `python -I "<rd>/repo_watch.py"`), a Merged line under 103b2 in RELAY.md and a progress row.
- **Failed:** `gh run view --job <id> --log-failed`. Likely spots: `e2e/touch-live.touch.ts` (new; first touch list in `e2e-parts.mjs`), `touch-tabs.touch.ts` (the Live view now sits over the TV's live screen, z-index 1 under the tab bar's 2), `android-emulator (phone 36)` (its keys go to the hidden TV list; ids unchanged). Fix on the PR head with `<rd>/fix-on-head.sh` (the handover commit sits on top), then scan, flip, push (a 403 "repository is disabled" right after the flip: wait 10 s, push again), arm with the same command.

## Next: 103b3 (RELAY.md: grep `103b3.`, 1 line; read 103b2's "Done in leg 705" and "Left for later" notes just above it)
Tablets (800–1280 wide): side rail (done in 103b1) and two panes, groups | channels, in `apps/tv/src/touch/touch-live-tab.tsx` (`TouchLiveTab`; today the groups are a chip row above the list at every width: `tabsPlacement(width) === 'side'` could pick the two-pane layout). CSS in `apps/tv/src/touch/touch-app.css` (the `.tk-live*` block at the end). Text-fit in four languages for the tab bar and the Live tab (memory `iptv-text-fit-check`). e2e: extend `e2e/touch-live.touch.ts` (800 wide case).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
