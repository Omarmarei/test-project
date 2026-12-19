# Lablo IPTV: relay leg 694, Phase 102 (touch-ready shared code): PR #116 (102d3b) armed; next 102d3c
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #115 (102d3a) merged** as `303e6997`; worktree merged with `origin/main` (`565472cb`); health 200, both Vercel projects green, repo private; repo watch: nothing new. Logged in RELAY.md.
- **PR #116 open and armed** at `246cc718` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 102d3b, ticked. `guideShape(density, screen)`, `moviesSizes(screen)`, guide/movies/series `screen` + `setScreen`, createApp's subscription calls all four; room from a new lazy words file `en-forms.js` (setup + Settings). Samsung main.js **499.7 KB of 500 (about 0.3 KB left)**. The repo stays public until the watcher merges.
- Local only, not pushed until #116 merges: this handover commit (HANDOVER.md).

## Do next
1. **When #116's notice comes:** if merged: `git -C <wt> fetch`, merge `origin/main`, the live check (health 200, repo private, both Vercel projects on the merge commit: `gh api repos/Omarmarei/test-project/commits/<sha>/statuses`), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 102d3b and a progress-log row. If it failed: read the failed job's log, fix on the PR head (`<rd>/fix-on-head.sh`), scan, flip public, push, re-arm.
2. **102d3c: home and search sizes from the screen** (RELAY.md grep `102d3c.`; constants `HOME_SHELVES`, `HOME_TILES`, `CHANNEL_TILES`, `tilesInView`; search's `tilesAcross`, `gridRowsShown`, `SEARCH_ROWS_SHOWN` in search.js, no main.js cost). Home's part costs main.js: **make room first** (memory `iptv-main-room-from-words`: `cities.*` ≈130 B needs a part; else look for more keys). Follow memory `iptv-viewport-102d3a` (pattern + 102d3b notes); e2e in `e2e/live-screen.spec.ts`. Build it uncommitted while #116 runs.
3. Then 102e (the touch kit and the `touch` Playwright project).
4. End each leg with `relay.py report … --next-step <step>`.

## For Omar (nothing blocks 102d3c)
- Unchanged from leg 689's list (`next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2).
