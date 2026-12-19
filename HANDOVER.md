# Lablo IPTV: relay leg 713, after PR #135 (step 103d3b) merges: commit and PR step 103e1, then 103e2
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #135 (103d3b: the TV's spinner, subtitles and cards through the touch player)** is armed at `2f15dcf6` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health`); CI was running at the handover. On a failure: read the failed job's log; a runner fault (memory `ci-runner-network-fault`) gets a flip public, 30 s, `gh run rerun <run> --repo Omarmarei/test-project --failed`, then the same `relay.py pr` line again.
- PR #134 (103d3a) merged in leg 712 as `00b9b8a9` after a re-run of the Android DNS fault; worktree merged with `origin/main` (`60ddf66f`), live-checked, logged in RELAY.md (with 103d3b's commit).
- **Uncommitted, green, step 103e1** (keep it out of #135): `apps/tv/src/touch/touch-guide.tsx` (new), `apps/tv/src/touch/touch-guide.test.ts` (new), `e2e/touch-guide.touch.ts` (new), `apps/tv/src/touch/touch-live.tsx` (draws `TouchGuide`), `apps/tv/src/touch/touch-app.css` (the block from "The Guide tab on a phone (step 103e1"), `.github/scripts/e2e-parts.mjs` (the spec in `e2e 3/4`'s touch list), `RELAY.md` (103e split into 103e1–3, 103e1 written up and ticked, 712 rows). Checked: lint, typecheck, unit 25,936, `build:tv` (Samsung main.js 499.9 KB unchanged), e2e `touch-guide` + `touch-tabs` 4 passed, mutation 24/24 (`<rd>/mutants-103e1.py`). PR body ready: `<rd>/pr-103e1.md`. Plus this handover's HANDOVER.md commit, local only.

## Do, in order
1. **When #135 merges:** fetch, `merge origin/main`, `repo_watch.py`; live check is CI's e2e (phone feature). Add a "103d3b PR #135 merged" row after the 712 rows (grep `^| 712 `) and a "Merged" line under 103d3b (RELAY.md, grep `103d3b. The TV's spinner`).
2. Commit 103e1 (scoped add of the files above; `test/rights-names.test.ts` after the add), scan the range, flip, push, `gh pr create --body-file <rd>/pr-103e1.md`, arm with the same flags (`--min-checks 24`).
3. **103e2** (RELAY.md, grep `103e2. The programme's details`): touch sheets for the TV guide's details and on-air menu, built uncommitted while #136 runs. Map from leg 712: `guide/programme-details.ts` (`DETAILS_SCREEN` 'programme' l.45, zone `DETAILS_ACTIONS` 'actions' l.46, `detailsActions` l.66, `Details.shown`/`full`/`followed` l.144–156, `open` pushes the screen l.193–215), `guide/ProgrammeDialog.tsx` (body l.76–145, buttons from `ACTION_TEXT` l.147–151: maybe reusable inside a `Sheet`, as setup reused the TV's views), `guide/now-menu.ts` (`NOW_SCREEN` 'guide-now', zone 'actions', `NOW_ACTIONS` l.22–27, `shown` l.50, push l.70–77), `guide/NowMenu.tsx`. `touchGuideShown` (touch-guide.tsx) must then stay true under both screens, and the TV's `.guide` dialog hide with the rest.

## Found in leg 712 (in memory `iptv-touch-guide-103e`)
- The guide's range starts a week back (the archive), so the day chips scroll to the day shown; late at night the day's list ends a few rows after the programme on air; the mock's Xtream rows are 1, 2, 10, 11, 3… (row 3 has no catch-up).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2.
