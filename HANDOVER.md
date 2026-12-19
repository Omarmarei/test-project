# Lablo IPTV: relay leg 714, after PR #136 (steps 103e1+103e2) merges: commit and PR step 103e3, then split and start 103f
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #136 (103e1 + 103e2: the touch Guide tab, its details and on-air menu as sheets)** is armed at `96fe1b76` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health`); CI was running at the handover. On a failure: read the failed job's log; a runner fault (memory `ci-runner-network-fault`) gets a flip public, 30 s, `gh run rerun <run> --repo Omarmarei/test-project --failed`, then the same `relay.py pr` line again.
- PR #135 (103d3b) merged in leg 713 as `78733741`; worktree merged with `origin/main` (`a3e3d1b0`), logged in RELAY.md.
- **Uncommitted, green, step 103e3** (keep it out of #136): `apps/tv/src/touch/touch-guide.tsx` (`guideLayout`, `onNowIndex`, the pane, `scrollList`/`centrePane` on resize), `apps/tv/src/touch/touch-guide.test.ts`, `apps/tv/src/touch/touch-live.tsx` (`layout={guideLayout(placement)}`), `apps/tv/src/touch/touch-app.css` (block from "The strip (or the pane) and the channel's day"), `e2e/touch-guide.touch.ts` (panes checks, 1280x800, new fr-CA/es-US fit tests), `RELAY.md` (103e3 written up and ticked, 103e ticked, 713 rows). Checked: lint, typecheck, unit 25,942, `build:tv` (Samsung main.js 499.9 KB unchanged), e2e touch-guide + touch-tabs 6 passed, mutation 9/10 (one equivalent; `<rd>/mutants-103e3.py`). PR body ready: `<rd>/pr-103e3.md`. Plus this handover's HANDOVER.md commit, local only.

## Do, in order
1. **When #136 merges:** fetch, `merge origin/main`, `repo_watch.py`; live check is CI's e2e (phone feature). Add a "103e1+103e2 PR #136 merged" row after the 713 rows (grep `^| 713 `) and a "Merged" line under 103e2 (RELAY.md, grep `103e2. The programme's details`).
2. Commit 103e3 (scoped add of the files above; `test/rights-names.test.ts` after the add; set its 713 row's commit), scan the range, flip, push, `gh pr create --body-file <rd>/pr-103e3.md`, arm with the same flags (`--min-checks 24`).
3. **103f** (RELAY.md, grep `103f. Home, movies, series`): one line only, so split it first into session-sized steps (one PR each) as 103e was (look A's boards; the TV's Home, movies, series, details and resume screens under `apps/tv/src/home/`, `apps/tv/src/movies/` or similar: ask an Explore agent for the paths), then build 103f1 uncommitted while #137 runs.

## Found in leg 713 (in memory `iptv-touch-guide-103e`)
- Sheets over a TV dialog: tap its zone via `nav.top.click`; not `TouchMenu` (its `onClose` runs before `onPick`). The "Follow your teams" tip alert takes taps after a first reminder: seed `tipsShown`. Scroll effects need a `resize` listener for a turn.
- Left for later (in RELAY.md): the TV's tips and alerts draw the TV's way over the touch app; "Wrong guide?" opens the TV's mapping picker.

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2.
