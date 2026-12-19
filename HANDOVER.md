# Lablo IPTV: relay leg 695, Phase 102 (touch-ready shared code): PR #117 (102d3c) armed; next 102e
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #116 (102d3b) merged** as `3a57c425`; worktree merged with `origin/main` (`7db4861a`); health 200, both Vercel projects green, repo private; repo watch: nothing new. Logged in RELAY.md.
- **PR #117 open and armed** at `69a41ca5` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 102d3c, ticked (and 102d3, 102d with it). `homeSizes(screen)`, `home.sizes`/`setScreen` in createApp's loop; Search's sizes take the screen and search.js follows `shape.screen` itself. Samsung main.js **499.7 KB of 500 (about 0.3 KB left)**. The repo stays public until the watcher merges.
- Local only, not pushed until #117 merges: this handover commit (HANDOVER.md).

## Do next
1. **When #117's notice comes:** if merged: `git -C <wt> fetch`, merge `origin/main`, the live check (health 200, repo private, both Vercel projects on the merge commit: `gh api repos/Omarmarei/test-project/commits/<sha>/statuses`), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 102d3c and a progress-log row. If it failed: read the failed job's log, fix on the PR head (`<rd>/fix-on-head.sh`), scan, flip public, push, re-arm.
2. **102e: the touch kit and the `touch` Playwright project** (RELAY.md grep `102e.`; read the scoping notes under 102d, lines around 1215–1245, and memory `iptv-touch-looks-page`, `iptv-viewport-102d3a`). The kit's list is the first caller of `Screen.scrollTo` / `home.scrollTo` / `search.scrollTo`. Split it if it is more than one PR. Main.js has about 0.3 KB left: make room first if the kit's main.js part costs more (memory `iptv-main-room-from-words`: `cities.*` ≈130 B is the last known set). Build it uncommitted while #117 runs.
3. Then 103 (the touch screens).
4. End each leg with `relay.py report … --next-step <step>`.

## For Omar (nothing blocks 102e)
- Unchanged from leg 689's list (`next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2).
