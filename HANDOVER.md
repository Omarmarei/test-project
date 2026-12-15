# Lablo IPTV: relay leg 636 opening prompt (leg 635, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- No PR is open; the repo is private. The branch is ahead of `origin` by leg 634's commits and this leg's, **not pushed**: `59ca8952` (P2's proof), `91d7a5be` (plan), and this handover.
- Green at `59ca8952`: typecheck, lint, the whole `pnpm test` (623 files), `build:tv` (main.js 490.6 of 500 KB on Tizen, relay worker 125.9 of 150), `build:web`, and the e2e of keyboard, licence-lock, tips, city-picker, text-fit, themes, plus phone-remote-api's 78c and 96x tests.
- **Uncommitted on purpose: P4's code (25 files in `apps/` and `packages/`, with the new `apps/tv/src/remote/phone-sound.ts`).** Not green, no tests yet. The same changes are in `<rd>/96x-p4.patch`.

## Next: finish 96x, in one PR (RELAY.md, grep "P4 as designed" and "P4 left")
1. **Make P4 green.** `pnpm typecheck` stopped at one error: `apps/web/test/remote-pad.test.ts:55` (its `send` takes `PadPress` now). Packages after it may have more: fixtures without `sound` (companion.test.ts's options, lazy/remote-file.test.ts:33-56, helper-mark and helper-mark-root props `muted`).
2. **Unit tests:**
   - protocol: `samples.ts` by lines 649 and 697 (`sound`, an unknown op, a hello with `sound`, with an unknown name), `relay-frames.test.ts:82` (`RELAY_SOUND_OPS`).
   - `relay-service.test.ts` (hello lists `sound` from `open`; none from `join`; the old exact hellos still pass), `engine-relay.test.ts`.
   - New `phone-sound.test.ts`: mute on and off, nothing played, kind `none`, Samsung's sound brought back by its keys and then Mute, the viewer's own mute, up/down end the mute, `stop` ends only its own.
   - `companion.test.ts`: the third argument of `open`, under an alert taken, gate and hidden refused, the bye ends the mute. `helper-requests.test.ts:175` (`sound` refused). Tizen `tv-mute.test.ts` and `index.test.ts:341`. Browser `?volume=own`.
   - Web: `phone-relay.test.ts:152, 301` and `remote-controller.test.ts:180, 825` (the hello event has `sound` now), `remote-state.test.ts:211`, `remote-pad.test.ts` (labels, repeats).
3. **e2e** in `e2e/phone-remote-api.spec.ts` (copy the 96x test's start): Mute alone by default; Mute before anything played is refused with its line; with a channel playing, the `<video>` is muted (`e2e/mute.spec.ts:26-65` reads it) and `phone-muted` shows; again, sound and no mark; "Disconnect the phone" while muted gives the sound back. With `&volume=own`: three buttons, and the console says `[lablo] TV volume: up`. Look at the row at 320 px in en and ar, and the mark.
4. **Mutants** `P4a…` in `<rd>/mutants-96x.py` (P1, P2, P3 all killed).
5. ADR-017's "Kinds" lines (56-57), architecture.md ("Built in step 96x"), then the whole unit suite, `build:tv`, `verify:web`, `test:relay`, `load:relay`, and the PR: `--min-checks 20`, or 23 if the diff touches the ffmpeg workflow.
6. Then 96y, 96z, then **step 98, the security audit Omar asked for** (RELAY.md, "Phase 28"): findings go to the private `Lablo-docs`, attacks only on the local stack.

## For Omar (add to his list)
- P4 on real TVs `[needs TV]`: Samsung 5.5 and 6.5 (volume up, down, mute; the sound back after leaving Lablo muted), the LG (Mute only). His question 8 is still unanswered; "Mute only on the LG" is being built.
- Keys for P2 (`pnpm dev`, `?keyboard=own`): Search, OK on the field, the phone icon beside Done.
- He asked on 2026-12-15 how long Android would take: answered about 20-30 legs for Android TV (an estimate, not planned; add it only if he says so).
- P3 on real phones once live, and his older items: `git show 449b781a:HANDOVER.md`.
