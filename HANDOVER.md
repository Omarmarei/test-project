# Lablo IPTV: relay leg 637 opening prompt (leg 636, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **96x (the phone, P1 to P4) is complete in code and proved.** P4's code is `428db391`, its docs and the relay test `5a0bf99c`. Working tree clean.
- **96x's PR:** leg 636 pushes the branch, opens the PR and arms it right after writing this. `RELAY pr --run iptv-20261101-214120` shows its number and state. If it shows PR #57 (96w, merged), the PR was never opened: scan, flip public, push, `gh pr create`, arm (CLAUDE.md, "Definition of done" item 2; `--min-checks 20`).
- Green on this PC: typecheck, lint, the whole `pnpm test` (624 files), `build:tv` (main.js 491.1 of 500 KB on Tizen, relay worker 126.1 of 150), `build:web`, `test:relay`, `load:relay`, the e2e of the sound buttons, the keyboard's "Phone" key and the QR's test (en, ar). 32 of 32 P4 mutants killed. Not run here: the whole `e2e:web` (CI's).

## Next, in order
1. **When the PR's notice comes.** Merged: `git fetch`, bring the worktree up to `origin/main`, do the live check (https://lablo.net/r and `/remote.webmanifest?lang=en` answer, `/v1/health` is ok), tick 96x in RELAY.md (line 1308) and add a log row. Failed: fix it before anything else.
2. **96y, consent and the no-trial lock** (RELAY.md line 1321). Until the PR merges, keep its work uncommitted. Read `docs/design/ux-pass.md` lines 16, 60, 70, 147-170 (S5, S6) and 309-316 (T5), and `docs/adr/ADR-016*.md` lines 70-76 and 202. Build with draft text marked `[draft for counsel]`; question 1 is unanswered, so build (a), "Not now (no free trial)" on the button. ADR-016 section A is amended for S6.
3. 96z (RELAY.md line 1322), then **step 98, the security audit Omar asked for** (line 1326): findings go to the private `Lablo-docs`, attacks only on the local stack.

## For Omar (add to his list)
- P4 on real TVs `[needs TV]`: both Samsungs (5.5 and 6.5) for volume up, down and Mute, and the sound back after leaving Lablo muted; the LG for Mute. His question 8 is still unanswered; "Mute only on the LG" is what was built.
- On an LG, a phone that dies without saying goodbye leaves the sound off until "Disconnect the phone" or the room's end: the TV says "Sound turned off from the phone". Ending it as soon as the phone is out of reach would bring the sound back each time a phone locks, so it wasn't built.
- P4's keys: `pnpm dev`, add `&volume=own` for the volume buttons; Settings › "Phone remote", join from a phone, play a channel, press Mute.
- P3 on real phones once live, and his older items: `git show 449b781a:HANDOVER.md`.
