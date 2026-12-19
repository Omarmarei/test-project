# Lablo IPTV: relay leg 705, PR #127 (step 103b1) open, then 103b2 (the Live tab on a phone)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #126 (103b0) merged** as `b943cfc3`; live check done (health 200, both Vercel green, repo private, repo watch nothing new). The phone walk passed with the page at the phone's width.
- **PR #127 (step 103b1, the touch tab bar) is armed** at `fe260f36` with `--min-checks 24`. Body: `<rd>/pr-103b1.md`. The repo is public while its CI runs; the watcher makes it private after the merge.
- Local, not pushed: this handover commit (HANDOVER.md). Push it with the next PR.

## When PR #127's notice arrives
- **Merged:** fetch, merge `origin/main`, live check (health, Vercel statuses on the merge commit, `python -I "<rd>/repo_watch.py"`), a Merged line under 103b1 in RELAY.md and a progress row.
- **Failed:** read the failed job's log (`gh run view --job <id> --log-failed`). Likely spots: `e2e/touch-tabs.touch.ts` (new; in `e2e-parts.mjs`'s second touch list), `android-emulator (phone 36)` if the fixed tab bar covers a later tap. Fix on the PR head with `<rd>/fix-on-head.sh` (the handover commit sits on top), then scan, flip, push and arm again with the same command, `--min-checks 24`.

## Next: 103b2 (RELAY.md: grep `103b2.`, about 1 line; and the "Mapped in leg 703" notes under 103b1 just above it)
The Live tab on a phone: the rail's groups as chips or a sheet, the channel list as `TouchList`, a tap plays (the TV's player), long-press → `TouchMenu` "Add to favourites" (`options.favourite`). Where things are: 103b's "Split in leg 702" notes (`LiveApp.tsx:213-508`, `live-state.ts` lines, the kit in `@lablo/ui/touch`). The phone walk reads `#app > [data-screen]` landing on `live/channels/0` and OK on a row: keep the nav ids or change the walk in the same PR. 103b1's wrap is `apps/tv/src/touch/touch-live.tsx` (`touchLive`): the Live tab's own view goes in there, in place of the TV's `LiveApp` when the live screen is on top. The screens inside should follow the window less the tab bar (102d3's `setScreen`, memory `iptv-viewport-102d3a`).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
