# Lablo IPTV: relay leg 678, Android (RELAY Phase 29): PR #102's notice, then 101e
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #102 is open and armed**: 101d, the network route. Head `52b9ae0d`, armed with `--min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`. The repo stays **public** until the watcher merges. This handover's commit is local only; don't push it until #102 has merged.
- **Leg 677:**
  - PR #101 (101c) merged as `8ff49c73`; its live check is green and noted.
  - **101d is done and ticked** (RELAY.md: grep `101d. The network route`). The emulator walk now checks that setup's lists and guide came through the route, plus 22 mock-fault requests compared against a direct fetch; all agreed on WebView 66. 49/49 mutants (`mutants-101d.py`, output `m101d.out` in the run folder).
  - The security review of the first push found two real holes, both fixed in `52b9ae0d`: response headers now pass by allowlist, and no exception can reach WebView's thread. Details are in memory `iptv-network-route-101d`.

## Do now
1. **When PR #102's notice arrives:**
   - **Merged:** run `git -C "<wt>" fetch`, then `git -C "<wt>" merge origin/main` (ff-only won't work: the handover commit sits on top). Live check: `/v1/health` answers 200 and both Vercel projects are green on the merge commit. Add "PR #102 merged (`<sha>`)" to 101d's note and a progress-log row, then commit.
   - **Failed:** read the failed job's log first.
     - `android-emulator`: leg 677 saw WebView DevTools flakes on a local emulator (RELAY 101h has the note). The walk retries once after "Cannot start http server for devtools"; a new kind of failure gets its own fix.
     - `changes`/`secrets` failing at checkout: `gh run rerun <id> --failed`.
     - Otherwise: fix, scan (range form), flip public, push, and arm again with `--min-checks 22`.
2. **101e, the player: open, stop, errors.** Read:
   - RELAY.md: grep `101e. The player` (line ~1502, plus its 101b sub-note about `ANDROID_KNOWN_ERRORS`).
   - PLAN-3 §101e: `docs/PLAN-3.md` line 88.
   - ADR-020 decisions 1 and 4 (the SurfaceView under the WebView; the player's commands join `LabloShell`).

   Today `packages/platform-android/src/index.ts:236` plays through `Html5Engine`. 101e replaces it with Media3 into the SurfaceView, driven through the bridge.
   - Requirements: `stop()` resolves only once the connection is closed; Media3's own retries are off for live; error codes map to `PlaybackErrorKind`, the HTTP status included.
   - Media3 downloads the streams itself, outside the route, so it needs the same guards: no exception on a WebView or bridge thread, and logs in debug builds only.
   - It's large: plan a mid-step stop.

## For Omar, still open (nothing blocks 101e)
- `omar-checklist.md` §2, Android item, point 3: which look (A/B/C). If it's still unanswered at 102e, build A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Vercel's firewall rule. Cloudflare Workers Paid when a store publishes; Neon Launch before the beta. Prices in the panel, and `PAYMENTWALL_TEST_UNTIL`, before a test sale. Mutation scope question (leg 637) unanswered. Older items: `next-670.md` beside this file.
