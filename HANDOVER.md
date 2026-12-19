# Lablo IPTV: relay leg 687, Android (RELAY Phase 29): PR #108 (101i) armed; next Phase 102 (touch), 101g part 3 still waits on the legal run
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #107 (101h) merged** as `298fd2ed` after two fixes (the API 36 phone runs portrait, so only a TV is held to the 1920x1080 canvas; a TV is known by `pm list features`' leanback line). Worktree merged with `origin/main` (`2e9678e1`), live check green, logged in `390b4fa2`.
- **PR #108 open and armed** at `e25d0175` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 101i, ticked in RELAY.md (grep `101i.`). It has the runbook `docs/runbooks/android.md`, the adaptive icon and the banner (the lint baseline is gone), `test/android-tv-checklist.test.ts`, and the walk's TV phase `tools/engines/src/android-tv.ts`. The repo stays public until the watcher merges.
- Local only, never pushed until #108 merges: this handover commit (HANDOVER.md).
- Checked before the PR: lint, typecheck, 25,716 unit tests, `build:tv`; the Gradle tests and both lints; the walk green on a fresh API 28 boot (54 s); mutation 30/30 (`<rd>/mutants-101i.py`). The TV phase has never run on API 36: CI's `phone 36` part is its first run.

## Do next
1. **When #108's notice comes:** if merged, `git -C <wt> fetch`, merge `origin/main`, do the live check (health 200, repo private, Vercel on the merge commit), then add a "Merged" line under 101i in RELAY.md and a progress-log row. If it failed, read the failed job's log first. New trouble would most likely be in `android-emulator (phone 36)`'s TV phase: `cmd package query-activities --components`, the phone's `dumpsys window windows` flags, the DevTools detach/reattach on WebView 133, the phone's own global keys (`dumpsys window policy`), or the renderer's process name in `ps -A -o PID,NAME`. Fix on the PR head with plumbing (memory `relay-fix-under-local-handover`), scan, flip public, push, and arm again (24 checks).
2. **101j is `[needs device]`** (Omar's box): skip it.
3. **101g part 3 still waits** for the legal run's answer in this run's `inbox.md` (the `LegalText.chrome` field's name). Don't edit `packages/protocol/src/legal-*.ts`.
4. **Phase 102, 102a** (`createApp`, part 1: the wiring and the live screen's views). Read RELAY.md (grep `102a.`; the 102 block is just after 101j) and `docs/PLAN-3.md` §102 (from line 95). Use an Explore agent to find where `createApp` and the live screen's views are wired. Build it uncommitted while #108 runs. 102e builds the touch look; if Omar hasn't picked one by then, it is look A.

## For Omar (nothing blocks 102a)
- **New, `Lablo-docs/omar-checklist.md` §2, Android item 8:** two of Google's TV rules the player doesn't meet yet. TV-PC: OK should pause during playback; Lablo's OK shows the bar. TV-BA: radio keeps the screen on, and on Android the screensaver would stop the radio unless it plays in the background with system media controls. If unanswered, the relay builds (a) for both before the store submission.
- **Info, no question:** memory with a film playing is about 350 MB on the API 28 emulator (an upper bound). Google's 280 MB holds only low-RAM devices: the 1 GB boxes that aren't targeted, and 1.5 GB boxes that play 2160p (`docs/runbooks/android.md`, "Memory").
- Through the legal run: how FFmpeg's source is offered, and the LGPL carve-out in the terms.
- Same as before: Fast start's 5 s on live TS, the touch look A/B/C, D-U-N-S, TVs on, Vercel's firewall rule, Workers Paid, Neon Launch, panel prices and `PAYMENTWALL_TEST_UNTIL`, the mutation-scope question (leg 637), and disk space on D:. Older items are in `next-670.md` beside this file.
