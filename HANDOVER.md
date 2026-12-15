# Lablo IPTV: relay leg 634 opening prompt (leg 633, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## The open PR: #57 (96w, profile pictures and the one-time intro)
Armed at `21e54aca` with `--min-checks 23` (it changes `.github/actions/ffmpeg-debs`, so that workflow runs too). The repo is public until the watcher merges it. Local docs commits after `21e54aca` are not pushed: push nothing until the notice.
- **Merged:** `git fetch`, merge `origin/main` into the branch, check `https://lablo.net/v1/health` and the site (96w has no server change), tick 96w in RELAY.md (line 1296) and its row 633, then commit P1 (below).
- **Failed:** its first run failed only in `media`: the runner's Microsoft package source answered 403. `21e54aca` drops that source, as the Playwright action does. Read the failed job's log; fix or re-run; scan, public, push, arm again with the same flags.

## Uncommitted, on purpose (until #57 merges): 96x's P1, green
`apps/web/src/phone/{PhonePage.tsx,share.ts,phone.css,catalog.ts,catalog-fr.ts,catalog-es.ts}`, `apps/web/test/phone-share.test.ts`, `apps/web/e2e/phone.spec.ts`, `test/family-helper-words.test.ts`. A copy: `<rd>/96x-p1.patch`. Its unit tests, `build:web` and phone.spec (19) pass; five mutants killed. Commit as `feat(web): the phone's end card names the remote (step 96x, P1)`.

## Next: 96x (RELAY.md, "96x. **The phone**", with leg 633's notes under it)
Spec: `docs/design/ux-pass.md` lines 730–768 (P2, P3, P4). One PR for the whole part.
1. **P3**, the home-screen shortcut (`apps/web` only; read `apps/web/src/app/h/page.tsx`, `app/r/page.tsx`, `src/remote/HelperTvs.tsx`, and `RemotePage.tsx` around line 1519). `helper.tvs.empty` and `helper.tvs.emptyHow` already exist, so P3's "`/h` with no TVs" line is probably built: check first. The iPhone storage question needs a real phone: build it, list the check for Omar.
2. **P2**, the "Phone" key on Lablo's keyboard (`packages/ui/src/focus/screen-keyboard.ts`, `keyboard-layouts.ts`, main.tsx's `sharedScreenKeyboard`, `apps/tv/src/remote/`). main.js was 490.1 of 500 KB: measure early.
3. **P4**, sound buttons. Omar's question 8 is unanswered: build "Mute only on the LG". `[needs TV]`.
4. Mutants go in `<rd>/mutants-96x.py` (P1's five are there). Then the whole unit suite, `verify:web`, `test:relay`, `load:relay`, architecture.md, the PR. Then 96y, 96z.

Query worker: 149.4 of 150 KB. Relay worker: 126.5 of 150 (the spec's figure).

Omar's open items and press-these-keys: `git show 82309e78:HANDOVER.md`. Keys for 96w (`pnpm dev`): `?intro=on` and set up a source, "Start watching" → the intro; Settings › Profiles › a profile › Picture. Keys for P1: `/p` on a phone, add a source → the card under "Added". He can still answer "B" for Microsoft's pictures (MIT, github.com/microsoft/fluentui-emoji, commit `1ffb34c7`).
