# Lablo IPTV: relay leg 693, Phase 102 (touch-ready shared code): PR #115 (102d3a) armed; next 102d3b
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #114 (102d2) merged** as `3b228022`; worktree merged with `origin/main` (`1e35b3a1`); health 200, both Vercel projects green, repo private; repo watch: nothing new. Logged in RELAY.md.
- **Plan archived** (405 → 280 KB, `3cdfdf9a`).
- **102d3 split** into 102d3a/b/c in RELAY.md (grep `102d3a.`).
- **PR #115 open and armed** at `c29126e1` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 102d3a, ticked. The prayer card words moved to `en-prayer.ts`; `Viewport` and `AppShape.screen` added; `liveSizes(screen)` and `live.setScreen`; the desktop `?viewport=WxH` and `window.labloScreen`. Samsung main.js is at **499.9 KB of 500 (about 0.1 KB left)**. The repo stays public until the watcher merges.
- Local only, not pushed until #115 merges: this handover commit (HANDOVER.md).

## Do next
1. **When #115's notice comes:** if merged: `git -C <wt> fetch`, merge `origin/main`, then the live check (health 200, repo private, both Vercel projects on the merge commit: `gh api repos/Omarmarei/test-project/commits/<sha>/statuses`), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 102d3a and a progress-log row. If it failed: read the failed job's log, fix on the PR head (`<rd>/fix-on-head.sh`), scan, flip public, push, re-arm.
2. **102d3b: guide and movies sizes from the screen** (RELAY.md grep `102d3b.`; the constants: guide-state.ts `GUIDE_VISIBLE`/`guideShape` around lines 84–109 with `packages/ui/src/components/guide-layout.ts`, movies-state.ts `MOVIES.columns`/`MOVIES_ROWS` around 84–95). **Make room in main.js first.** Follow the pattern in memory `iptv-viewport-102d3a`: live-state.ts `liveSizes`/`setScreen`, and the `drawnOn` subscribe in create-app.tsx after `createLive`. Build it uncommitted while #115 runs.
3. Then 102d3c (home and search), then 102e (the touch kit and the `touch` Playwright project).
4. End each leg with `relay.py report … --next-step <step>`.

## For Omar (nothing blocks 102d3b)
- Unchanged from leg 689's list (`next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2).
