# Lablo IPTV: relay leg 673, Android (RELAY Phase 29): finish 100c
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work there, never in the main checkout.

## State
- Branch = main's `f2fe7a49` plus four local commits, **none pushed**: `9121a67e` (100a/100b ticks), `a61bc65f` (handover), `321c73af` (100d ticked), `506018a7` (the Android proof shell, 100c partial), plus this handover's commit. They all go out with 100c's PR (scan `origin/main..HEAD`). No PR open; repo private.
- **Leg 672 did 100d:** the three looks are Omar's private Design canvas https://claude.ai/artifact/J1UPAwH6zRS6GedUt6kLTp; the question (A recommended) is in `Lablo-docs/omar-checklist.md` §2, Android item, point 3. Unanswered at 102e → build A. Memory: `iptv-touch-looks-page`.
- **Leg 672 started 100c:** tools on `D:/tools/android/`, the shell `platforms/android/`, the probe's answers on the API 28 TV emulator (WebView 66.0.3359.158) in `docs/spikes/results.md`, section "Android: the shell's probe". Memory `iptv-android-tools` holds the tool traps.

## Do now
1. Read `RELAY.md` 100c's note (grep `100c. Android tools`, about 10 lines): what is done and the six things left, in order. PLAN-3 100c is `docs/PLAN-3.md` lines 77-80. The shell: `platforms/android/app/src/main/kotlin/net/lablo/player/MainActivity.kt` (172 lines) and `app/src/main/assets/probe/probe.js`.
2. Source `artifacts/672-android/env.sh` before any Android tool; build with `./gradlew.bat assembleDebug` from `platforms/android/` (no `-p`). Boot: `emulator.exe -avd lablo-tv28 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -port 5554` (background); `pnpm mock` running; then `bash artifacts/672-android/probe-run.sh emulator-5554 20`.
3. Left, in order: (1) video through the page (try `-gpu host`; the translucent window crashed swiftshader; a SurfaceView under the transparent WebView showed black); (2) phone emulator: Omar's point 7 in the checklist (room on D:); unanswered → phone half in CI (101b); (3) the lablo.net DNS block + a check that fails if it resolves; (4) the Lab (`dist/tv-lab/webos`) in the shell, S0-S3, S7, S10 into results.md; (5) ADR-020; (6) the PR. **D: has 6.2 GB free**: no new images or AVDs without checking.

## For Omar, still open (nothing here blocks 100c's TV half)
- `omar-checklist.md` §2 Android item: point 3 (the look, A/B/C) and point 7 (room on D: for the phone emulator, a/b/c). D-U-N-S waits for the register number.
- TVs: wait for him to say they are on (RELAY 99c's note); no LG soak. Vercel's firewall rule (`Lablo-docs/security/report-2026-12.md` part 1). Cloudflare Workers Paid when a store publishes; Neon Launch before the beta. Before the sale: prices in the panel; a test sale needs `PAYMENTWALL_TEST_UNTIL`. Mutation scope question (leg 637) unanswered: full holds. Older items: `next-670.md` beside this file.
