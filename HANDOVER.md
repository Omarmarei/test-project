# Lablo IPTV: relay leg 635 opening prompt (leg 634, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- No PR is open. #57 (96w) merged as `f08c5e95`, deploy ok, the repo is private again, and lablo.net's health, `/`, `/h` and `/p` answered 200.
- The branch has `origin/main` merged in, plus this leg's commits, **not pushed**: `32bba6fe` (96x P1 and P3), `dda42bb5` (P2, its e2e left), `93176a4c` (plan), and this handover. The tree is clean.
- Green at `93176a4c`: lint, typecheck, the whole `pnpm test` (623 files). Not run since P2: `build:tv`, any TV e2e, `verify:web`, `test:relay`, `load:relay`.

## Next: finish 96x, in one PR (RELAY.md, "96x. **The phone**", with leg 634's notes under it)
1. **P2's proof.** How it is built: RELAY's "P2 as built". Code: `packages/ui/src/focus/keyboard-layouts.ts` (`lastKeys`), `screen-keyboard.ts` (`setScreenKeyboardPhone`), `apps/tv/src/main.tsx` (grep `setScreenKeyboardPhone`), `apps/tv/src/remote/companion.ts` (`type`, `toField`, `typing`), `HelperMark.tsx`, `lazy/helper-mark-root.tsx`.
   - `pnpm build:tv` first: main.js was 490.1 of 500 KB before P2.
   - e2e to write: in `e2e/phone-remote-api.spec.ts` (its "phone's keyboard (step 78c)" test, line 350, uses `keyboard=own`): Search → the keyboard → Phone → the `phone-remote` screen; a phone taken → back on the search field, focused, `phone-typing` shown; the phone types → the text in, the mark gone; Phone again with that phone here → no screen, only the mark. Also: no Phone key in onboarding, and the tip `keyboard-phone` not offered after a press on the second opening.
   - e2e to run: keyboard, tips, text-fit, themes, city-picker, phone-remote-api. Look at the key's icon, its caption and the mark in en and ar.
   - Mutants P2a… in `<rd>/mutants-96x.py` (P1's 5 and P3's 17 are there, all killed).
2. **P4**, sound buttons: `docs/design/ux-pass.md`, "### P4". Omar's question 8 is unanswered: build "Mute only on the LG". `[needs TV]`. Relay worker: 126.5 of 150 KB (the spec's figure).
3. The whole unit suite, `verify:web`, `test:relay`, `load:relay`, architecture.md ("Built in step 96x"), then the PR. `--min-checks 20`, or 23 if the diff touches the ffmpeg workflow. Then 96y, 96z.

## For Omar (add to his list)
- P3 on real phones once it is live. Android: `lablo.net/h` with a TV kept → "Add to Home screen" → the icon opens "Your TVs". iPhone, in Safari: Share → "Add to Home Screen" → open the icon, "Type your TV's code", keep the phone as a helper, close and open the icon: is the TV still listed? Did a TV kept in Safari show there too? (The app's words assume it doesn't; that is not checked on a phone.)
- Keys for P2 (`pnpm dev`, `?keyboard=own`): Search, OK on the field, the phone icon beside Done.
- His older open items and press-these-keys: `git show 82309e78:HANDOVER.md`. Keys for 96w: `?intro=on` and set up a source, "Start watching" → the intro; Settings › Profiles › a profile › Picture. Keys for P1: `/p` on a phone, add a source → the card under "Added". He can still answer "B" for Microsoft's pictures (MIT, github.com/microsoft/fluentui-emoji, commit `1ffb34c7`).
