# Lablo IPTV: relay leg 679, Android (RELAY Phase 29): PR #102's notice, then the rest of 101e
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #102 (101d) is open and armed again** at `09ca5adc` (`--min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`). Its `web 2/2` had failed: `backup-logins.spec.ts` 81g1 (ar) lost its keys to the prayer-times offer. The fix (`prayerOff` seeded at the restart) is in that commit alone and passed locally. The repo stays **public** until the watcher merges.
- **Local only, never pushed:** `5dfc9f85` (leg 677's handover, restacked on the fix) and this leg's handover commit on top of it.
- **101e part 1 is uncommitted in the worktree, all green** (17 files; a copy is `101e-part1.patch` in the run folder). It is described under 101e in RELAY.md (grep `Partial, leg 678`), with the progress-log rows for leg 678. Checked: Kotlin 37 JVM tests plus both lints, lint, typecheck, 25,597 unit tests, `build:tv`, `build:android:test`. By hand on the API 28 emulator: preview, full screen, zaps never above one provider connection, a 404 shown as PRV-HTTP-404.

## Do now
1. **When PR #102's notice arrives:**
   - **Merged:** `git -C "<wt>" fetch`, then `git -C "<wt>" merge origin/main`. Live check: `/v1/health` answers 200 and both Vercel projects are green on the merge commit. Add "PR #102 merged (`<sha>`)" to 101d's note in RELAY.md. Then commit 101e part 1 by scoped `git add`: the 17 files of `101e-part1.patch` (`grep "^diff --git"` lists them), RELAY.md included.
   - **Failed:** read the failed job's log first. A fix goes onto `09ca5adc` alone: memory `relay-fix-under-local-handover` has the recipe, since local commits and uncommitted work sit on top. Then scan the range, flip public, push, and arm again with `--min-checks 22`.
2. **The rest of 101e, in the order of RELAY.md's "Left" list under 101e:**
   - the walk's player checks (`tools/engines/android-walk.ts` after `runRouteChecks`, logic and tests in `src/android-walk.ts`);
   - media for CI's `android-emulator` job (`.github/workflows/ci.yml`: the `media` job's cache key near line 708; the emulator job's mock near line 420);
   - mutants (the list is drafted there);
   - the runbook `docs/runbooks/android.md`;
   - the PR.

   Memory `iptv-android-player-101e` has the by-hand recipe: `/__mock/connections`, the `provider-errors` scenario and channel 3, the keys, and the `LabloPlayer` log lines.
   - Read first: `packages/platform-android/src/exo-engine.ts`, `platforms/android/app/src/main/kotlin/net/lablo/player/ShellPlayer.kt`, and RELAY.md's 101e lines.

## For Omar, still open (nothing blocks 101e)
- `omar-checklist.md` §2, Android item, point 3: which look (A/B/C); unanswered at 102e, build A. D-U-N-S waits for the register number.
- TVs: wait for him to say they are on. Also open: Vercel's firewall rule, Cloudflare Workers Paid when a store publishes, Neon Launch before the beta, the prices in the panel and `PAYMENTWALL_TEST_UNTIL` before a test sale, and the mutation-scope question (leg 637). Older items: `next-670.md` beside this file.
