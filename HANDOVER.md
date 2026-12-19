# Lablo IPTV: relay leg 703, fix PR #125 (step 103a3c, the phone walk by taps)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #125 (step 103a3c) failed CI** at `88b3c0c9`: only `android-emulator (phone 36)` (and `gate`). The repo is private again. Body: `<rd>/pr-103a3c.md`. Failed log saved: `<rd>/pr125-fail.log` (run 50500918739; the artifact `android-emulator-report-pixel_6` has `report.json` with `taps`/`fileTaps` and the screenshots).
- PR #124 (103a3b) merged as `46ef9721`, live check done (health 200 after a 503 during the deploy, both Vercel green, repo private, repo watch nothing new); RELAY.md has its Merged line and row (in `88b3c0c9`).
- Local, not pushed: this handover commit (HANDOVER.md). **Uncommitted:** RELAY.md, the 103b split (sub-steps 103b1–103b3 with code locations). It is plan text, finished; commit it once #125 merges (or put it in the fix commit).

## The failure
Every step passed up to "a tap on the title, off the field" (landed: editing '', DOM focus on BODY). Then **"a tap on "Add source"" did not land**: after 183 s it saw `form · fields 0, editing onboarding-playlist, DOM focus on onboarding-playlist`. So the Add tap hit the playlist field, or put the focus back on it. **The whole file walk passed** (DocumentsUI, the done screen, counts, the name), so the taps, the dump and the scaling work.
Likely cause: the system keyboard was still closing when the walk read Add's box (`tapProbe`, 400 ms settle), so the page or the WebView moved under the tap. Or the title tap's blur and the keyboard's `hidden` event ran the TV's focus engine back to fields 0. Read `report.json`'s `taps` (Add's CSS point vs its screen point, the WebView bounds) and the `android-*.png` screenshots first. Fix ideas:
- wait until the IME is gone (the dump has no IME window, or `dumpsys input_method` says so) and the box stops moving (read it twice);
- or end the edit with `Escape`/`blur()`.

Fix in `tools/engines/src/android-touch.ts` (`phoneTouch.tap`, `phoneSteps`' end-edit) with a unit test, then the whole `pnpm test`, typecheck and lint.

## Do next
1. Fix PR #125 as above. Commit on the head (the local handover commit is on top: `<rd>/fix-on-head.sh`; memory `relay-fix-under-local-handover`). Then the secrets scan (range form), the flip to public, the push, and re-arm: `RELAY pr --run iptv-20261101-214120 --number 125 --feature "The phone's emulator walk sets the app up by taps and picks a file (step 103a3c)" --min-checks 23 --private-after --deploy-status --health-url https://lablo.net/v1/health`. The 23 checks are the 20 listed plus 2 android-emulator legs and gate.
2. When it merges: fetch, merge `origin/main`, live check, `python -I "<rd>/repo_watch.py"`, the Merged line under 103a3c, a progress row. Commit the 103b split.
3. Then 103b1 (RELAY.md: grep `103b1.`). **The phone walk's later checks (live, guide, Settings, player by keys) depend on the TV's Live view on a phone.** Each 103b sub-step changes the walk with it (memory `iptv-phone-walk-taps-103a3c`).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3). About 2.5 GB freed on D: would let the phone emulator start locally.
