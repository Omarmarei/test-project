# Lablo IPTV: relay leg 691, Phase 102 (touch-ready shared code): PR #113 (102d1) armed; next 102d2
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #112 (102c) merged** as `4de90539`; worktree merged with `origin/main` (`97ecc21b`); health 200, both Vercel projects green on the merge commit, repo private. Logged under 102c and in the progress log.
- **PR #113 open and armed** at `f5a8ad52` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 102d1, ticked in RELAY.md (grep `102d1.`). `Screen.scrollTo(zone, top, view?)` moves a zone's view without the focus; new data keeps it until the focus moves; live keeps the focused row's chunk. 102d is split in three there (d1, d2, d3, with the scoping's file lines). Samsung main.js 499.5 KB of 500 (**about 0.5 KB left**). The repo stays public until the watcher merges. Early on it lists 21 checks; `android-emulator` (2) and `gate` appear later, so 24.
- Local only, never pushed until #113 merges: this handover commit (HANDOVER.md).
- **Omar in leg 690's tab (in memory):** the repo watch after each merge (`iptv-repo-watch-each-merge`), and the relay has no cap; legs on 102 and 103 run at medium effort, the rest at xhigh, switched by each report's `--next-step` (`relay-effort-by-step`).

## Do next
1. **When #113's notice comes:** if merged: `git -C <wt> fetch`, merge `origin/main`, the live check (health 200, repo private, both Vercel projects on the merge commit), then `python -I "<rd>/repo_watch.py"` (its line goes in the row; anything "NEW" goes to Omar), a "Merged" line under 102d1 and a progress-log row. If it failed and this leg runs at medium, the notice says to hand over (`--next-step fix-pr-113`). Otherwise: read the failed job's log, fix it on the PR head with plumbing (`<rd>/fix-on-head.sh`), scan, flip public, push, re-arm.
2. **102d2. Home's and search's shelf windows follow a scroll** (RELAY.md grep `102d2.`). **Make room in main.js first** (memory `iptv-main-room-from-words`; measure with `pnpm exec tsx tools/build/build-tv.ts --platform tizen --target app`, then `stat -c %s dist/tv/tizen/main.js`, 1,757,147 now). Their vertical windows aren't zones. Home: the `top` signal at home-state.ts 326, `syncTop` 398–405, `rest()` 411–426. Search: `syncTop` 477–484 over `SEARCH_ROWS_SHOWN`, `inView` 364–368, `fill` 374–383. Each state gains its own scroll (the focused shelf kept, no focus move), tested as 102d1's are (live-state.test.ts and navigator.test.ts, "step 102d"). Build it uncommitted while #113 runs.
3. Then **102d3** (sizes from `shape`; RELAY.md's 102d3 lists every constant with its lines). 101j is `[needs device]`; 101g part 3 waits on the legal run's answer.
4. End each leg with `relay.py report … --next-step <step>`.

## For Omar (nothing blocks 102d2)
- Unchanged from leg 689's list: TV-PC and TV-BA (`Lablo-docs/omar-checklist.md` §2, Android item 8), FFmpeg's source offer and the LGPL carve-out (legal run), Fast start's 5 s on live TS, the touch look A/B/C, D-U-N-S, TVs on, Vercel's firewall rule, Workers Paid, Neon Launch, panel prices and `PAYMENTWALL_TEST_UNTIL`, the mutation-scope question (leg 637), disk space on D:. Older items are in `next-670.md` beside this file.
