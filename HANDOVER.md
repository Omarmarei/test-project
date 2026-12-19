# Lablo IPTV: relay leg 709, PR #130 (step 103c1) armed; then commit 103c2a, then 103c2b
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #130 (103c1, the portrait player's picture in a box) is armed** at `03e4c5b4` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health`). PR #129 (103b3) merged as `a30fc17f`, live-checked, 103b ticked.
- Local commit not pushed: this handover's commit on top of `03e4c5b4` (HANDOVER.md only).
- **Uncommitted, done and green: step 103c2a** (the portrait player's lines and buttons). Files: `apps/tv/src/touch/touch-player.tsx`, `touch-player.test.ts`, `touch-app.css`, `touch-icons.tsx`, `e2e/touch-live.touch.ts`, `RELAY.md` (103c2 split into 103c2a, ticked, and 103c2b; rows 708 for 103c1's id and 103c2a). Lint, typecheck, unit 25,917, `build:tv` (main.js unchanged 499.9 KB); e2e "its lines and buttons" 4 passed; mutation 10/10 + 1 equivalent (`<rd>/m103c2a.out`). PR body: `<rd>/pr-103c2a.md`.

## Do, in order
1. **When #130 merges:** fetch, `merge origin/main`, health and Vercel (the watcher checked them), `repo_watch.py`; its live check is CI's e2e (a phone feature, nothing on lablo.net). Add the row "103c1 PR #130 merged" under the 708 rows in RELAY.md, then commit 103c2a (the files above, scoped add), run `test/rights-names.test.ts` after the add, scan the range, flip, push, `gh pr create --body-file <rd>/pr-103c2a.md`, arm with the same flags.
   **If #130 fails:** the 103c2a work shares files with it (touch-player.tsx, touch-app.css, e2e). Snapshot 103c2a first (memory `relay-fix-under-local-handover`, "Two uncommitted steps"), then fix with `<rd>/fix-on-head.sh` (one local handover commit).
2. **Then 103c2b** (RELAY.md: grep `103c2b.`, read its "Found in leg 708" note): the channels under the buttons. The way to play a tapped row is open (zap's 350 ms, a new Player method in main.js at 499.9 KB, or `watchFound`), and so is the windowed list (a player `channels` zone, or touch.js's own). Pick by main.js cost and the one-path-in rule; write the choice into the plan.

## For Omar (nothing blocks)
- The LG TV moved to a new LAN address, 192.168.1.x (device `tv` updated); Lablo was opened on it at his request.
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
