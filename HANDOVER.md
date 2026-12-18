# Lablo IPTV: relay leg 676, Android (RELAY Phase 29): PR #100's notice, then 101c
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work there, never in the main checkout.

## State
- **PR #100 is open and armed** (101b: CI jobs `android` and `android-emulator`; head `ea59e978`, `--min-checks 22 --private-after --deploy-status --health-url`). Both Android jobs are green on it; 11 suite checks were still running at handover. The repo is **public** until the watcher merges and makes it private. Two commits are local only (`d2a5248c` CI note, and this handover's): don't push them until #100 has merged.
- **Leg 675:** PR #99 merged (`72e0f743`), live check green, noted under 101a. **101b done and ticked** (RELAY.md, grep `101b. CI`): 26/26 mutants (`mutants-101b.py` in the run folder), lint, typecheck, 25,402 unit tests, `build:tv` green; the walk passed locally and on CI (setup to the live screen on WebView 66 in 21 s). PR #100 needed four CI fixes, all in 101b's note and memory `iptv-android-walk-101b.md`.

## Do now
1. **When PR #100's notice arrives:**
   - **Merged:** `git -C "<wt>" fetch` and `git -C "<wt>" merge origin/main`. Live check: `/v1/health` is 200 and Vercel is green on the merge commit; nothing user-facing changed (CI, the walk, the shell's network rules). Add "PR #100 merged (`<sha>`)" to 101b's note and a progress-log row, and commit.
   - **Failed:** read the failed job's log first. If `changes` or `secrets` failed at checkout with "Failed to connect to github.com port 443", that's GitHub's network: `gh run rerun <id> --failed`, no re-arm needed (memory `ci-runner-network-fault`). Otherwise fix it, run the secrets scan (range form), check the repo is public, push, and run `RELAY pr` again with `--min-checks 22`.
2. **101c, the adapter** (RELAY: grep `101c. The adapter`; PLAN-3 §101c line 86; ADR-020 decisions 4–5, `docs/adr/ADR-020-android-shell.md` lines 24–25; the key findings, `docs/spikes/results.md` lines 436 and 448–452). It's large: plan a mid-step stop. Its map (leg 675, Explore):
   - `packages/platform-api/src/index.ts`: `interface Platform` L327–415 (`info`, `keyToIntent`, `ownKeyboard?`, `textKey`, `onLifecycle`, `rootBackPolicy`, `deviceSecret`, `setScreenSaver`, `screenReader`, `speak`, `volume?`, `exitApp`); `DeviceInfo` L17–39; `PlatformId` already has `'android'`.
   - The model is `packages/platform-webos/src/index.ts`: key table L31–56, text keys L63–71, `readDeviceInfo` L113–131, `createWebosPlatform` L138–183. Android maps by `KeyboardEvent.key`, never `keyCode`: the colour keys, Info, captions and audio track arrive with keyCode 0, and CH± with 33/34. Browser adapter: `packages/platform-browser/src/index.ts` L20–83, L148–182.
   - `apps/tv/src/platform.ts` L13–21: Android falls through to the browser adapter today. Add a branch, and the dep in `apps/tv/package.json` L15–18.
   - `eslint.config.js`: `PACKAGES` L17–28, `PLATFORM_ADAPTERS` L29, `TIZEN_GLOBALS`/`WEBOS_GLOBALS` L84–85 (add `ANDROID_GLOBALS = ['LabloShell']`), the spreads at L125, L165, L202, L218 and L439, and the per-adapter blocks at L442–449. `test/lint-boundaries.test.ts` L35–58 and L161–180.
   - `tools/build/src/platform-files.ts` L165–181: Android's foreign list gets `BROWSER_MARKER` in 101c. `platform-files.test.ts` L219 expects `[]` today.
   - Kotlin `MainActivity.kt`: the `Bridge` at about L197–204, `dispatchKeyEvent` L105, `onBackPressed` L110 (Back must reach the page, then delete `GestureBackNavigation` from `platforms/android/app/lint-baseline.xml`). Also `settings.textZoom = 100`, so the system font size doesn't scale the TV layout.
   - Typing: `packages/ui/src/focus/text-editor.ts` L129 picks the own keyboard from `ownKeyboard`. Use our keyboard on a TV and the system's on a phone.
   - CLAUDE.md L45, L54 and the boundary table at L103 name the adapters.
   - Check on the emulator with `pnpm android:walk`; the walk then drives real keys. Until 101c, its keys go to the page as DevTools key events.

## For Omar, still open (nothing blocks 101c)
- `omar-checklist.md` §2, Android item, point 3: the look (A/B/C); unanswered at 102e → A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Vercel's firewall rule. Cloudflare Workers Paid when a store publishes; Neon Launch before the beta. Prices in the panel, and `PAYMENTWALL_TEST_UNTIL`, before a test sale. Mutation scope question (leg 637) unanswered. Older items: `next-670.md` beside this file.
