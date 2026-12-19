# Lablo IPTV: relay leg 715, while PR #138 (step 103f1) runs: build 103f2 (the Library tab) uncommitted
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #138 (103f1: the Home tab on a phone)** is armed at `5db4d2e9` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health`); CI was running at the handover. On a failure: read the failed job's log; a runner fault (memory `ci-runner-network-fault`) gets a flip public, 30 s, `gh run rerun <run> --repo Omarmarei/test-project --failed`, then the same `relay.py pr` line again.
- Leg 714: PR #136 (103e1+103e2) merged as `91dd874b`, PR #137 (103e3) merged as `a630e1c9`; worktree up to date with `origin/main`; both logged in RELAY.md. 103f split into 103f1–103f5 (RELAY.md, grep `103f. Home, movies, series`).
- Clean worktree apart from this handover's HANDOVER.md commit (local only, pushes with the next PR).

## Do, in order
1. **When #138 merges:** fetch, `merge origin/main`, `repo_watch.py`; live check is CI's e2e (a phone feature). Add a "103f1 PR #138 merged" row after the 714 rows (grep `^| 714 `) and a "Merged" line under 103f1's "Left for later" (grep `103f1. The Home tab`).
2. **103f2, the Library tab** (RELAY.md, grep `103f2. The Library tab`; the TV side's paths and lines are in the "Split in leg 714" bullet just above it). Pattern: `apps/tv/src/touch/touch-home.tsx` (view over the TV's screen, hidden by an `<html>` attribute; taps are `screen.click`; scrolls move the zone's view by `Screen.scrollTo` so posters come). The grid is `movies-state.ts`' grid zone (windowed reads: check how `TouchList` drives a vertical zone, `packages/ui/src/touch/TouchList.tsx`, and whether a grid zone needs rows of columns). The Library tab opens only Movies today (`touch-live.tsx` `pickTab` :82-90); Series needs `hosts.series` (create-app.tsx :948-953 wires series). Build it uncommitted while #138 runs; new files first, shared-file edits (touch-live.tsx, touch-app.css) are fine since #138 holds nothing uncommitted. e2e: new `e2e/touch-library.touch.ts` in the part with the least time (`gh run view <id> --json jobs`) of `.github/scripts/e2e-parts.mjs`.

## Found in leg 714 (in memory `iptv-touch-home-103f`)
- Posters follow the state's view (`top` and each zone's `position().top`), not the DOM; mock posters are blank placeholders; `restartWith` keeps no recent channels; text-fit on a page that scrolls must hide what its scroll cuts.
- Mutation survivor `invite-cut` (`<rd>/mutants-103f1.py`): 103f5's fr/es fit of Home should kill it.

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2.
