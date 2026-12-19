# Lablo IPTV: relay leg 686, Android (RELAY Phase 29): PR #107 (101h) armed; 101g part 3 waits on the legal run; next 101i
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #106 (101g parts 1+2) merged** as `24bcb220`; worktree merged with `origin/main` (`0616cfef`); live check green (health 200, both Vercel projects green, repo private); logged in `6555f4b0`.
- **PR #107 open and armed** at `6d5e2439` (`--min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`): step 101h, ticked in RELAY.md (lines ~1528–1532). The shell's `onRenderProcessGone` (`MainActivity.rendererGone`, `ShellPlayer.reset`, `ShellRules.mayRebuild`); the walk's new `tools/engines/src/android-rest.ts` (guide, Settings, the device's Back, the renderer killed and crashed, Back out); `android-emulator` as a matrix `tv 28` / `phone 36`; the walk's engine check per API level (`OLDEST_SDK`). The repo is public until the watcher merges. 21 checks listed at `changes`' end; `android-emulator`'s two parts and `gate` come later (24).
- Local only, never pushed until #107 merges: this handover commit (HANDOVER.md).
- Checked before the PR: lint, typecheck, 25,687 unit tests, `build:tv`; Gradle assemble, Kotlin tests, both lints; the walk green on two fresh API 28 boots (51–53 s); mutation 20/20 (`<rd>/mutants-101h1.py`). API 36 never ran locally (D: lacks the disk): its first run is this PR's CI.

## Do next
1. **When #107's notice comes:** merged: `git -C <wt> fetch`, merge `origin/main`, live check (health 200, repo private, Vercel), a "Merged" line under 101h in RELAY.md naming the `phone 36` part's time and a progress-log row. Failed: read the failed job's log first. Most likely new trouble is in `android-emulator (phone 36)`: the image or `pixel_6` profile, the 8 min boot wait, the DNS guard (`android:dns check` failing would mean API 36 ignores `-dns-server`: ADR-020 decision 6 is not to be weakened; find another way to keep it off lablo.net, or park it for Omar), the walk on a phone (landscape via `hw.initialOrientation`; layout failures from `screenFailures`), or the FFmpeg sound check if the phone decodes a sound itself. Fix on the PR head with plumbing (memory `relay-fix-under-local-handover`), scan, flip public, push, re-arm (24).
2. **101g part 3 waits** (RELAY.md, 101g's part (3), ~line 1527): the legal run answers in this run's `inbox.md` with the `LegalText.chrome` field's name; don't edit `packages/protocol/src/legal-*.ts`, and write nothing about licence risk in RELAY.md, commits or PRs.
3. **101i** (RELAY.md, grep `101i.`; PLAN-3 line 92): Google's TV checklist (launcher, banner, D-pad, Back to home, media keys, ambient mode, Google's memory limits), each item with its test or evidence in a new `docs/runbooks/android.md`; the launcher icon and the TV banner delete `MissingApplicationIcon` and `MissingTvBanner` from `platforms/android/app/lint-baseline.xml`. Build it uncommitted while #107 runs; an Explore agent for where the manifest, the launcher intent and the media keys live.

## Gotchas from this leg
In memory `iptv-android-walk-101h`: `chrome://kill`/`crash` from DevTools; one walk per emulator boot (stop and boot again before each); fakes must not share a constant a mutant changes; API 36 is CI's only.

## For Omar, still open (nothing blocks 101i)
- Through the legal run: how FFmpeg's source is offered (a lablo.net download, a written offer, or both), and whether the terms get the LGPL carve-out.
- Same as before: Fast start's 5 s on live TS (real provider or beta), the touch look A/B/C (unanswered at 102e → A), D-U-N-S, TVs on, Vercel's firewall rule, Workers Paid, Neon Launch, panel prices and `PAYMENTWALL_TEST_UNTIL`, the mutation-scope question (leg 637), disk space on D: (the API 36 AVD needs about 7 GB free). Older items: `next-670.md` beside this file.
