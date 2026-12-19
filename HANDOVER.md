# Lablo IPTV: relay leg 692, Phase 102 (touch-ready shared code): PR #114 (102d2) armed; next 102d3
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #113 (102d1) merged** as `ad0f0071`; worktree merged with `origin/main` (`7772095c`); health 200, both Vercel projects green on the merge commit, repo private; repo watch: nothing new. Logged under 102d1 and in the progress log.
- **PR #114 open and armed** at `e6e0f52e` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 102d2, ticked in RELAY.md (grep `102d2.`). `Home.scrollTo(first)` / `Search.scrollTo(first)` move the shelves' `top`, the focus stays; `scrolledAt` holds the view until the focus moves. Samsung main.js 499.6 KB of 500 (1,757,303 bytes with workers; **about 0.4 KB left**). The repo stays public until the watcher merges.
- Local only, never pushed until #114 merges: this handover commit (HANDOVER.md).

## Do next
1. **When #114's notice comes:** if merged: `git -C <wt> fetch`, merge `origin/main`, the live check (health 200, repo private, both Vercel projects on the merge commit: `gh api repos/Omarmarei/test-project/commits/<sha>/statuses`), `python -I "<rd>/repo_watch.py"` (anything "NEW" goes to Omar), a "Merged" line under 102d2 and a progress-log row. If it failed at medium effort, hand over with `--next-step fix-pr-114`; otherwise read the failed job's log, fix on the PR head with `<rd>/fix-on-head.sh`, scan, flip public, push, re-arm.
2. **102d3. Sizes from `shape`** (RELAY.md grep `102d3.`: it lists every constant with its lines). **Make room in main.js first** (memory `iptv-main-room-from-words`; measure with `pnpm exec tsx tools/build/build-tv.ts --platform tizen --target app`, then `stat -c %s dist/tv/tizen/main.js`). 102d3 is large: consider splitting it in the plan (e.g. d3a `AppShape` + tokens, d3b per-screen windows) before coding. Build uncommitted while #114 runs.
3. Then 102e (the touch kit and the `touch` Playwright project). 101j is `[needs device]`; 101g part 3 waits on the legal run's answer.
4. End each leg with `relay.py report … --next-step <step>`.

## Gotchas from leg 691
- A mutation script that restores files with Python's `write_text` on Windows writes CRLF: restore with `newline=''` or run `dos2unix` on the touched files after (leg 691 did).
- `e2e/home.spec.ts` under load: 3 tests failed once at the onboarding's first `data-ready` (5 s, before Home); all 8 passed alone. Not a retry in CI's sense; watch for it.

## For Omar (nothing blocks 102d3)
- Unchanged from leg 689's list: TV-PC and TV-BA (`Lablo-docs/omar-checklist.md` §2, Android item 8), FFmpeg's source offer and the LGPL carve-out (legal run), Fast start's 5 s on live TS, the touch look A/B/C, D-U-N-S, TVs on, Vercel's firewall rule, Workers Paid, Neon Launch, panel prices and `PAYMENTWALL_TEST_UNTIL`, the mutation-scope question (leg 637), disk space on D:. Older items are in `next-670.md` beside this file.
