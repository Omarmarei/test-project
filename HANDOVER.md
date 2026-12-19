# Lablo IPTV: relay leg 681, Android (RELAY Phase 29): 101f part 3, the rest (stats, buffers, radio, leaving)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #103 (101e) merged** (`528a417b`); live check green (health 200, both Vercel projects, repo private). No PR open.
- **Local only, never pushed** (one PR at the end of 101f): `301cf638` part 1 (tracks, text subtitles; checked on the device), `d8653e20` part 2 (picture subtitles PGS/DVB; the mock's film 206 gains both tracks), `dab447cb` part 3 partial (fit and mute), plus this handover commit. Tree clean.
- Checked at `dab447cb`: lint, typecheck, 25,633 unit tests, Kotlin tests and both lints, `verify:media` (at `d8653e20`), the walk on a fresh emulator boot. `build:tv` not run since leg 679 (do it before the PR).

## Do next
1. **101f part 3, what is left, in order** (RELAY.md: grep `Part (3) partial, leg 680`, read that bullet and the 101f split above it):
   - **Stats:** `playerStats()` on the bridge (JSON kept volatile at the shell's 200 ms tick, read on the bridge thread like `tracksJson`): Media3's `videoFormat`/`audioFormat` (width, height, codecs, bitrate, channels), `videoDecoderCounters` (rendered, dropped); `decodedBytes` null. `ExoEngine.stats()` parses it (`EngineStats`, `packages/player/src/engine.ts` 129–163). Add the method to `bridge-wire.test.ts`'s METHODS.
   - **Buffers:** `LoadOptions.buffer` (`EngineBuffer`, engine.ts 186–199) into `playerLoad` and a `DefaultLoadControl` per load (`ShellPlayer.build`), plus the device's memory class for the bytes held.
   - **Radio by hand:** stream 108 (MP3, `radio`): first frame is the clock moving (101e's `onIsPlayingChanged`).
   - **Leaving:** a live stream when the app hides (`ExoEngine.suspend/resume`, exo-engine.ts ~308–316, pauses today): on resume go to the live edge (`seekToDefaultPosition`) or stop and reload; pick one and note why.
   - Read first: `packages/platform-android/src/exo-engine.ts` (183–320), `platforms/android/app/src/main/kotlin/net/lablo/player/ShellPlayer.kt` (load/build/tick/layout), `PlayerRules.kt`.
2. Then part 4: the walk's checks for parts 1–3 (text cue on film 206, picture cues via the shell's `picture cues n=` log, a fit via `fit <fit>`), mutants, runbook (`docs/runbooks/android-build.md`, "The player"), `build:tv`, the PR (one for all of 101f).

## Gotchas from this leg (not yet elsewhere)
- By-hand device scripts to copy: `artifacts/680-android/subs-check.ts`, `pics-check.ts`, `fit-check.ts` (gitignored; the routes to film 206 and the Picture button are in memory `iptv-android-player-101e`).
- The track menu offers "Size" for a picture track too, where it changes nothing (noted for part 4 in RELAY.md).
- `cd` into the worktree inside a Bash call moved the session's folder again: use subshells `( cd … && … )` or absolute paths.

## For Omar, still open (nothing blocks 101f)
- `omar-checklist.md` §2, Android item, point 3: which look (A/B/C); unanswered at 102e, build A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Also open: Vercel's firewall rule, Cloudflare Workers Paid when a store publishes, Neon Launch before the beta, the prices in the panel and `PAYMENTWALL_TEST_UNTIL` before a test sale, and the mutation-scope question (leg 637). Older items: `next-670.md` beside this file.
