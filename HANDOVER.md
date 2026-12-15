# Lablo IPTV: relay leg 631 opening prompt (leg 630, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
## FIRST: PR #56 failed CI (a real failure, fixed, NOT pushed)
- Job e2e 1/4: `e2e/tips.spec.ts:307` pinned the old Arabic `tips.kids.body`, which 96v changed. Fixed in the last `test(tv)` commit, passes locally (2 tests): `pnpm exec playwright test tips --project chromium --no-deps -g "What's new"`.
- Then: secrets scan, flip public, push, arm #56 again (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). The repo is private now. Keep 96w's files out of the push.
- Merged: merge origin/main, live check, tick 96v (RELAY.md line 1283).
## 96w: F6 (pictures) built, UNCOMMITTED in the worktree; copy in `<rd>/96w-f6.patch`
- Green: lint, typecheck, `pnpm test` (622 files), build:tv, e2e viewers-page (10). Query worker 149.4 of 150 KB, startup.js 36.3, main.js 489.7.
- Left for F6: e2e who and sync-tvs-api, mutants, engines, architecture.md. Differs from the spec: 6 columns x 3 rows, the letter first (not 4 x 4).
## 96w: F5 (the intro) NOT built. Design:
- Main shows it at onboarding's `finish` (main.tsx, `openOnboarding`), one viewer only, through `whoStart` with `intro`; not after "Not now" where a licence policy locks.
- Mark: `tipsShown` id `who-intro` (edit `tip`), no new field; `showLive` then does `tips.claim('who-intro')`.
- Dev and test copies only with `?intro=on` (as `tourOn` in dev/dev-screens.tsx and .store.ts), so other walks don't change.
- `who.ts`: zone `start` ("Start watching", focused) under the tiles; OK on "Me" renames (`editProfile` viewer name); once a second viewer is added it is the usual picker. "Me" (`viewers.me`) for the main viewer with no name: WhoApp, ViewersPage `viewerName`, the name form's hint.
Then 96x, 96y, 96z. Omar's items and press-these-keys: `git show 82309e78:HANDOVER.md`.
