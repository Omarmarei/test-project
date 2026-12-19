# Lablo IPTV: relay leg 710, PR #132 (step 103c2b) armed; then step 103d (player, landscape)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #132 (103c2b: the portrait player's channels, a tap zaps there) is armed** at `f0e57392` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health`). PRs #130 (103c1) and #131 (103c2a) merged in leg 709 (`44a8dbd7`, `bc704f86`), live-checked; 103c, 103c2 and 103c2b are ticked in RELAY.md.
- Local commit not pushed: this handover's commit on top of `f0e57392` (HANDOVER.md only). Nothing else uncommitted.

## Do, in order
1. **When #132 merges:** fetch, `merge origin/main`, health and Vercel (the watcher checked them), `repo_watch.py`. The live check is CI's e2e (a phone feature, nothing on lablo.net). Add a row "103c2b PR #132 merged" under the 709 rows in RELAY.md (grep `^| 709 `).
   **If #132 fails:** fix with `<rd>/fix-on-head.sh` (one local handover commit), rescan, flip, push, re-arm.
2. **Step 103d, player landscape** (RELAY.md: grep `103d. Player, landscape`, a one-line step: split it first, one PR each). Read look A's phone board (`project/LookA-phone.dc.html`, the player sideways) and 103c1's "Left for later" note (grep `Left for later (103c2)`): the picture modes' rects (4:3, zoom) on a phone's full screen are still in the 1920 space; the TV's failure card, spinner and subtitles are hidden under the portrait view. Today, landscape shows the TV's player (`touchPlayerShown` needs height > width, `apps/tv/src/touch/touch-player.tsx` 30–32). Samsung main.js is at 499.9 KB of 500: keep new code in touch.js.
   Build it uncommitted while #132's CI runs; commit after the merge.

## Found in leg 709 (already in memory `iptv-touch-player-103c`)
- A touch list with no Screen zone: `PlayerChannels` windows rows itself. Text-fit over a scrolling list: `playerMisfits`/`hideEdges` in `e2e/touch-live.touch.ts`.
- A handover naming a TV's real LAN address failed the secrets scan: write device addresses as `192.168.1.x`.

## For Omar (nothing blocks)
- He asked "remaining legs?": about 40 legs he doesn't block (103 about 28, 104 about 10, 105a–c about 4), plus the [needs Omar/TV/device] items.
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
