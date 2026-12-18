# Lablo IPTV: relay leg 675, Android (RELAY Phase 29): PR #99's notice, then 101b
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work there, never in the main checkout.

## State
- **PR #99 is open and armed** (101a: Android in `tools/build`, `pnpm build:android`; head `dc1948cb`, 20 checks because `package.json` changed, `--private-after --deploy-status --health-url`). The repo is **public** until the watcher merges it and makes it private. This handover's commit is local only: don't push it until #99 has merged.
- **Leg 674:** PR #98 merged (`5a3f2cad`), live check green, noted under 100c. **101a done and ticked** (RELAY.md, grep `101a. The build`): 22/22 mutants killed (`mutants-101a.py` in the run folder), lint, typecheck, 25,389 unit tests, `build:tv` green; `pnpm build:android` built the unsigned release `.aab`/`.apk` and the debug `-test.apk`/`-lab.apk`; the test copy runs on the API 28 emulator's WebView 66 (language screen, D-pad moves focus). Runbook: `docs/runbooks/android-build.md`. Lessons: memory `iptv-android-build-101a.md`.

## Do now
1. **When PR #99's notice arrives:**
   - **Merged:** `git -C "<wt>" fetch` and `git -C "<wt>" merge origin/main`. Live check: `/v1/health` is 200 and Vercel is green on the merge commit; nothing user-facing changed (the build tool and the Android shell only). Then add "PR #99 merged (`<sha>`)" to 101a's note and a progress-log row, and commit.
   - **Failed:** read the failed job's log and fix (the `engines` job runs: `tools/build` changed; the CSS gate's messages now say Chromium 66). Then the secrets scan (range form), flip public, push, and `RELAY pr` again with `--min-checks 20`.
2. **101b, CI** (RELAY: grep `101b. CI`; PLAN-3 line 85): job `android` (Gradle build, Kotlin tests, Android lint) and job `android-emulator` (API 28 TV image, opens the test copy, one walk against the mock provider). The walk lives in `tools/engines` beside `src/cdp.ts` (tools may not import each other; Playwright needs WebView 105+, so drive DevTools directly: the debug build enables WebView DevTools). Both jobs go into `.github/scripts/changes.mjs`, `gate`'s `needs`, and CLAUDE.md's check count (20 becomes 22). Ask an Explore agent for file paths and line ranges: the CI workflow's job list and `gate`, `changes.mjs`'s job map, the tests that pin them (`test/ci-*.test.ts`), and how `tools/engines` starts Chrome and talks CDP. Read only those.
   - **From 101a for 101b:** `pnpm build:android --target dev` writes `dist/packages/lablo-android-<v>-test.apk` (needs `JAVA_HOME` and `ANDROID_SDK_ROOT`). CI starts the DNS guard before the emulator (ADR-020, decision 6); `pnpm android:dns serve` binds UDP 127.0.0.1:53, so check whether the runner needs `sudo` for it. The phone half (API 36) runs only in CI (Omar's point 7 unanswered → b). CI's actions are named by commit sha, never by tag.
   - Until #99 merges, 101b stays uncommitted.

## For Omar, still open (nothing blocks 101b)
- `omar-checklist.md` §2, Android item, point 3: the look (A/B/C); unanswered at 102e → A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Vercel's firewall rule. Cloudflare Workers Paid when a store publishes; Neon Launch before the beta. Prices in the panel, and `PAYMENTWALL_TEST_UNTIL`, before a test sale. Mutation scope question (leg 637) unanswered. Older items: `next-670.md` beside this file.
