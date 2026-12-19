# Lablo IPTV: relay leg 716, while PR #139 (step 103f2) runs: build 103f3 (a movie's details and resume) uncommitted
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #139 (103f2: the Library tab on a phone)** is armed at `ce0098f2` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health`). On a failure: read the failed job's log; a runner fault (memory `ci-runner-network-fault`) gets a flip public, 30 s, `gh run rerun <run> --repo Omarmarei/test-project --failed`, then the same `relay.py pr` line again.
- Leg 715: PR #138 (103f1) merged as `40953b64`, logged; 103f2 built, ticked and logged in RELAY.md (grep `103f2. The Library tab`); repo watch: nothing new.
- Clean worktree apart from this handover's HANDOVER.md commit (local only, pushes with the next PR).

## Do, in order
1. **When #139 merges:** fetch, `merge origin/main`, `repo_watch.py`; live check is CI's e2e (a phone feature). Add a "103f2 PR #139 merged" row after the 715 rows (grep `^| 715 `) and a "Merged" line under 103f2's "Left for later".
2. **103f3, a movie's details and resume** (RELAY.md, grep `103f3. A movie's details`). TV side: `apps/tv/src/movies/movie-details.ts` (`MOVIE_SCREEN` :33, `MOVIE_ACTIONS` :34, `RESUME_ACTIONS` :37-41, `onSelect` :202-210) and `MovieDetailsScreen.tsx`. Pattern: `apps/tv/src/touch/touch-library.tsx` / `touch-home.tsx` (view over the TV's screen hidden by an `<html>` attribute; taps are `screen.click(zone, i)`; pass `version`-like signal values down as props). Wire in `touch-live.tsx` beside `libraryShown` (the details come from the Library, Home and search; `tabOf` already maps `movie` to the library tab). Walk a movie's seek bar in the touch player (103d3a's "Left for later"). e2e: new `e2e/touch-movie.touch.ts` in the part with the least time (`gh run view <id> --json jobs`) of `.github/scripts/e2e-parts.mjs` (4/4 got touch-library, 1/4 touch-home).

## Found in leg 715 (in memory `iptv-touch-home-103f`)
- With `@preact/signals` a child component with unchanged props does not redraw when the parent reads a signal: pass `version` down.
- Mutation survivor `no-scrollto` (`<rd>/mutants-103f2.py`, `m103f2.out`): the mock's 6 movies fill one TV grid row; 103f5 needs a bigger catalog to walk it.

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2.
