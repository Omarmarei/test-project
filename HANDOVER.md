# Lablo IPTV: relay leg 704, PR #126 (step 103b0) open, then 103b1 (the touch tab bar)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #125 (103a3c) merged** as `b3277a08` after leg 703's fix `c018052f` (taps measured in `window.visualViewport`, read until steady, refused off screen). Live check done: health 200, both Vercel green, repo private, repo watch nothing new.
- **PR #126 (step 103b0, new) is armed** at `53c706ce` with `--min-checks 24` (21 listed at the start + 2 android-emulator legs + gate). Body: `<rd>/pr-103b0.md`. The repo is public while its CI runs; the watcher makes it private after the merge.
  - 103b0: the touch app's page as wide as the phone. PR #125's unzoomed phone screenshot showed the touch app at a quarter of its size (Android's `width=1920` TV page, 1648 CSS px wide on the phone). `touch.tsx` `fitViewport` now sets `width=device-width, initial-scale=1` in `openTouch`; the phone walk fails a phone page wider than `TOUCH_PAGE_MAX` (1280).
- Local, not pushed: this handover commit (HANDOVER.md + RELAY.md's 103b1 notes). Push it with the next PR.

## When PR #126's notice arrives
- **Merged:** fetch, merge `origin/main`, live check (health, Vercel statuses on the merge commit, `python -I "<rd>/repo_watch.py"`), a Merged line under 103b0 and a progress row. If you can, read the phone job's state: the walk now fails by itself if the page is wider than 1280.
- **Failed:** read the failed job's log (`gh run view <id> --log-failed`). If it's `android-emulator (phone 36)`: the touch app is now about 411 CSS px wide on the phone, so setup's taps and the later key checks (live, guide, Settings, player on the TV's 1920x1080 Live view) run in a narrow page. The artifact `android-emulator-report-pixel_6` (uploaded only on a failure) has `report.json` (`taps`, each step's `state.viewport`) and screenshots. Fix it on the PR head. The local handover commit sits on top, so use `<rd>/fix-on-head.sh` (memory `relay-fix-under-local-handover`). Then scan, flip, push and arm again with the same command, `--min-checks 24`.

## Next: 103b1 (RELAY.md: grep `103b1.`, read its "Mapped in leg 703" notes, about 10 lines)
They give the wrap (a Fragment of `LiveApp` + `TouchTabs`, so `#app > [data-screen]` stays), each tab's opening (`nav.handle('BACK')` back to `live`, never `pop()`), the tab shown, the words ("Library" needs a touch words part `en-touch.ts`), the icons and the sizes. Playwright `touch` at 360 and 800, en and ar. A new spec goes into `e2e-parts.mjs`'s `touch` list.

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
