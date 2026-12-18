# Lablo IPTV: relay leg 677, Android (RELAY Phase 29): PR #101's notice, then 101d
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work there, never in the main checkout.

## State
- **PR #101 is open and armed** (101c, the Android adapter and the shell's bridge; head `a6cea914`, `--min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`). 22 checks = the 20 listed at first + `android-emulator` (after `android`) + `gate`. The repo is **public** until the watcher merges. This handover's commit is local only: don't push it until #101 has merged.
- **Leg 676:** PR #100 (101b) merged as `9e25465e` after three CI fixes (a race in the remote page's lineup e2e; the walk's first typed character lost; WebView once refusing DevTools at first start). Live check green and noted. **101c done and ticked** (RELAY.md, grep `101c. The adapter`): 42/42 mutants (`mutants-101c.py` in the run folder), lint, typecheck, 25,491 unit tests, `build:tv`, `build:android`, Gradle tests and lint green; on the API 28 emulator the walk passed, and real keys, Back into the page and out through `exit()`, and a relaunch worked.

## Do now
1. **When PR #101's notice arrives:**
   - **Merged:** `git -C "<wt>" fetch`, then `git -C "<wt>" merge origin/main` (this handover's local commit is on top, so ff-only won't work). Live check: `/v1/health` is 200 and both Vercel projects are green on the merge commit. Nothing on the TVs changed: their bundles only gained a tree-shaken branch. Add "PR #101 merged (`<sha>`)" to 101c's note and a progress-log row, then commit.
   - **Failed:** read the failed job's log first. `android-emulator` already handles the two flakes seen (typing, `devtoolsRefused`); a new one gets its own fix. `changes`/`secrets` failing at checkout on GitHub's network: `gh run rerun <id> --failed`. Otherwise fix it, scan (range form), flip public, push, re-arm with `--min-checks 22`.
2. **101d, the network route** (RELAY: grep `101d. The network route`, line ~1497; PLAN-3 §101d, `docs/PLAN-3.md` line 87; ADR-020 decision 3, `docs/adr/ADR-020-android-shell.md` lines 17–23). It's large, so plan a mid-step stop.
   - Native side: `MainActivity.kt` `netRoute` (L355) and `NetRules.kt` (HttpURLConnection today → OkHttp, streamed body, redirects, `X-Lablo-Status`/`X-Lablo-Final-Url`, 304 as 200 + header).
   - Page side: the adapter rewrites a provider address into `/net/?u=`, and the data engine reads `X-Lablo-Status` (`packages/data/src/ingest.ts`, `epg-ingest.ts`). `download-limits.ts` stays enforced.
   - Also make `shouldInterceptRequest`'s `Log.i(NET_TAG, "intercept …$url")` (L108) debug-only: a store build shouldn't log provider addresses.
   - **Done when** the mock's fault scenarios give the same results as on webOS. Add checks to `pnpm android:walk` (emulator recipe: memory `iptv-android-build-101a`, `iptv-android-adapter-101c`).

## For Omar, still open (nothing blocks 101d)
- `omar-checklist.md` §2, Android item, point 3: the look (A/B/C); unanswered at 102e → A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Vercel's firewall rule. Cloudflare Workers Paid when a store publishes; Neon Launch before the beta. Prices in the panel, and `PAYMENTWALL_TEST_UNTIL`, before a test sale. Mutation scope question (leg 637) unanswered. Older items: `next-670.md` beside this file.
