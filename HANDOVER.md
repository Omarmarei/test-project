# Lablo IPTV: relay leg 711, PR #133 (step 103d1) armed; then step 103d2 (the "Full screen" button)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #133 (103d1: the player held sideways) is armed** at `8b915ff8` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health`). PR #132 (103c2b) merged in leg 710 as `334e6064`, live-checked (health 200, repo watch nothing new); 103d is split into 103d1–3 in RELAY.md and 103d1 is ticked.
- Local commit not pushed: this handover's commit on top of `8b915ff8` (HANDOVER.md only). Nothing else uncommitted.

## Do, in order
1. **When #133 merges:** fetch, `merge origin/main`, health and Vercel (the watcher checked them), `repo_watch.py`. The live check is CI's e2e (a phone feature, nothing on lablo.net). Add a row "103d1 PR #133 merged" under the 710 rows in RELAY.md (grep `^| 710 `).
   **If #133 fails:** fix with `<rd>/fix-on-head.sh` (one local handover commit), rescan, flip, push, re-arm.
2. **Step 103d2** (RELAY.md: grep `103d2. The "Full screen"`): the button over the upright picture asks the Android shell to turn the phone sideways, and upright again on leaving the player. First find whether the shell's bridge has anything for orientation (Explore agent: `apps/android` shell's JS bridge and its `requestedOrientation`; how `packages/platform-android` calls the shell, e.g. `shell.playerLoad` in `exo-engine.ts`). If there's no bridge for it, decide by the plan's own words ("with 103m if the bridge isn't there"): tick nothing, note it under 103d2, and go to **103d3** (the seek bar for a catch-up's or movie's position, drag to seek, both shapes; the TV's spinner, failure card and subtitles shown through the view). View code: `apps/tv/src/touch/touch-player.tsx` (`TouchPlayer`, `wide`, `useQuiet`), CSS `apps/tv/src/touch/touch-app.css` from `/* The player on a phone held upright` to the end. Samsung main.js is at 499.9 KB of 500: keep new code in touch.js.
   Build it uncommitted while #133's CI runs; commit after the merge.

## Found in leg 710 (in memory `iptv-touch-player-103c`)
- Look A has no sideways board; frame a box (never `frame(null)`) so 4:3 is in the phone's space.
- A mutant that only times out names no check: add an explicit `expect` and rerun.

## For Omar (nothing blocks)
- About 39 legs he doesn't block (103 about 27, 104 about 10, 105a–c about 4), plus the [needs Omar/TV/device] items.
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
