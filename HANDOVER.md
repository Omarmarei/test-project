# Lablo IPTV: relay leg 680, Android (RELAY Phase 29): PR #103's notice, then the rest of 101f part 1
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #102 (101d) merged** (`120905a7`); live check green. 101e is done: part 1 `02823fbb`, the walk, CI media, runbook and 34/34 mutants `4ac7d144`.
- **PR #103 (101e) is open and armed** at `b1953925` (`--min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`). Its first run failed in `android-emulator`: the walk's typed link lost its first character after the field had shown it. `b1953925` is that fix alone (`typeWhenReady` waits for the whole link and retypes; route/player checks run only once setup landed). The repo is **public** until the watcher merges.
- **Local only, never pushed:** this leg's handover commit (HANDOVER.md) on top of `b1953925`.
- **101f part (1) is uncommitted in the worktree, green** (13 files incl. RELAY.md; a copy is `101f-part1.patch` in the run folder). RELAY.md under 101f has the split into 4 parts and "Part (1) partial, leg 679", plus the progress-log rows. Checked: lint, typecheck, 25,628 unit tests, Kotlin tests and both lints, `build:android:test`, the walk on a fresh boot; audio switching on the emulator by hand.

## Do now
1. **When PR #103's notice arrives:**
   - **Merged:** `git -C "<wt>" fetch`, `git -C "<wt>" merge origin/main`. Live check: `/v1/health` 200 and both Vercel projects green on the merge commit. Add "PR #103 merged (`<sha>`)" to 101e's note in RELAY.md (grep `Done in legs 678–679`). Then commit 101f part 1 by scoped `git add` (the 13 files: `grep "^diff --git" 101f-part1.patch`).
   - **Failed:** read the failed job's log first. A fix goes onto `b1953925` alone with the handover commit restacked on it: memory `relay-fix-under-local-handover`. Scan the range, flip public, push, arm again with `--min-checks 22`.
2. **101f part (1), what is left:** subtitles on the device. A film with SRT in MKV (VOD 206 "اختبار الصوت المتعدد", or any `vod` film): Movies → the film → Play, then the SUBTITLES key (`ClosedCaptionToggle`) or the tracks menu; a cue must reach the overlay and clear at its end. `artifacts/679-android/tracks-check.ts` (gitignored) is the one-off script that did the audio check (DevTools, `LabloShell.playerTracks()`, the menu's `[data-testid=tracks-audio-list] [data-selected]`); copy its shape. Then RELAY.md's parts (2) picture subtitles, (3) fit/mute/stats/buffers/radio/leaving, (4) the walk's checks, mutants, runbook, PR.
   - Read first: RELAY.md's 101f lines (grep `101f. The player`), `packages/platform-android/src/exo-engine.ts`, `platforms/android/app/src/main/kotlin/net/lablo/player/ShellPlayer.kt`.

## Gotchas from this leg (not yet elsewhere)
- The player's `data-playing` is a list place, not the channel number; a tune shows as `data-plays` rising. Tracks menu items are `tracks-audio-<track id>` (`tracks-audio-1:0`), not indexes.
- Digits don't work on the live list, only in full screen: OK first, then the digit.
- Channel 4 (stream 104, `media: bilingual`) carries ar + en sound: the quick live check for audio tracks.
- `cd` into the worktree inside a Bash call moves the session folder (seen twice): use absolute paths.

## For Omar, still open (nothing blocks 101f)
- `omar-checklist.md` §2, Android item, point 3: which look (A/B/C); unanswered at 102e, build A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Also open: Vercel's firewall rule, Cloudflare Workers Paid when a store publishes, Neon Launch before the beta, the prices in the panel and `PAYMENTWALL_TEST_UNTIL` before a test sale, and the mutation-scope question (leg 637). Older items: `next-670.md` beside this file.
