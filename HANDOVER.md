# Lablo IPTV: relay leg 682, Android (RELAY Phase 29): PR #104 (101f) armed; then 101f2
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #104 open and armed** (step 101f, all four parts; head `4feee7ef`, `--min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`). The repo is public until the watcher merges it. `RELAY pr --run iptv-20261101-214120` shows its state.
- Local only: this handover commit (after `4feee7ef`). Tree otherwise clean. Until #104 merges, later work stays uncommitted and nothing else is pushed.
- Checked at `4feee7ef`: lint, typecheck, 25,646 unit tests, Kotlin tests (PlayerRulesTest 22) and both Android lints, `build:tv` (Samsung main.js 499.9 KB, webOS 487.9), `e2e/player.spec.ts` (13), mutation 36/36 (`mutants-101f.py` in the run folder). The Android walk with the new shell-player checks passed on a fresh emulator boot (34 s) before the last change (the controller's `cues` case reusing `onCue` to fit Samsung's budget); CI's `android-emulator` walks that change.
- Nothing runs locally: the low-memory reaper stopped the emulator, mock and DNS guard.

## Do next
1. **When the PR notice comes:** merged: `git -C <wt> fetch` and merge `origin/main` into the branch, live check (`https://lablo.net/v1/health` 200, both Vercel projects green, repo private; 101f has no web part), then in RELAY.md note the merge on the 101f line (grep `Built in legs 679–681`) and add a progress-log row. Failed: read the failed job's log (`gh run view --log-failed`), fix, scan, flip public, push, re-arm with the same `RELAY pr` line.
2. **101f2** (RELAY.md: grep `101f2. The track menu knows a picture subtitle track`): a picture text track (PGS, DVB, VobSub by Media3's `sampleMimeType`) gets `picture: true` in `PlayerRules.tracksJson` / `TrackInfo`, `Track` in `packages/player/src/engine.ts` gains an optional `picture`, `parseExoTracks` (`packages/platform-android/src/exo-engine.ts`) reads it, and `styleRows` / the menu (`apps/tv/src/player/track-menu.ts` 46–48 and 113, `TrackMenuPanel.tsx` 237–243) leave the style rows out while one is on. Keep it tiny: Samsung's main.js has about 0.1 KB left (memory `iptv-android-player-101e`). Then 101g (AC3, E-AC3, MP2).

## Gotchas from this leg (not yet elsewhere)
- `runShellPlayerChecks`' fake in `android-walk.test.ts` asserts inside `client.send`; `readProbe` swallows that throw as `null`, so an unexpected probe shows up as a "closed" menu or an empty reading, not as an error.
- By-hand script for stats, HOME and back, radio and the film: `artifacts/681-android/part3-check.ts` (gitignored).

## For Omar, still open (nothing blocks 101f2)
- Not blocking: Fast start asks every engine for 5 s of media before playing (39d, chosen for AVPlay); Media3's own is 1 s. On the mock it costs nothing; on a provider that sends live TS at its own pace Android's start could wait up to 5 s. Remote config's `liveBufferSeconds` sets it for every TV. Look at it on a real provider (101h or the beta). Written in RELAY.md under 101f part 3.
- `omar-checklist.md` §2, Android item, point 3: which look (A/B/C); unanswered at 102e, build A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Also open: Vercel's firewall rule, Cloudflare Workers Paid when a store publishes, Neon Launch before the beta, the prices in the panel and `PAYMENTWALL_TEST_UNTIL` before a test sale, and the mutation-scope question (leg 637). Older items: `next-670.md` beside this file.
