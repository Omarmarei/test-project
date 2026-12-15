# Lablo IPTV: relay leg 632 opening prompt (leg 631, 2026-12-15)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. No open PR, nothing uncommitted, the repo private. Local commits `9024f5b9` (96w) and the docs after it are not pushed.

## Done in leg 631
- 96v: PR #56 merged (`192727c4`), deploy and health ok, ticked.
- 96w: F6 (pictures) and F5 (the intro) built and committed in `9024f5b9`. Green: `pnpm test` (622 files), typecheck, lint, `build:tv`, e2e viewers-page, who, tv-bundle, no-production.
- Omar chose the pictures (set A, drawn for Lablo, then the 16 older ones): settled. He was told he can answer "B" for Microsoft's set; if he does, its licence is MIT (github.com/microsoft/fluentui-emoji, commit `1ffb34c7`).

## Next: finish 96w (RELAY.md lines 1296–1310, the "Left, in order" list)
1. `e2e/who-intro.spec.ts` (not written; `dev-screens.tsx` names it), en and ar, the dev app with `?intro=on`. Models: `e2e/who.spec.ts` lines 482–600 ("+ Add", `typeName`), `e2e/tips.spec.ts` lines 425–437 and 703–745 (`playOnce`, the tour with `&tour=on`), `e2e/licence-no-trial.spec.ts` lines 60–95 ("Not now" with a locking rule: no intro). `startWatching` in `e2e/onboard.ts` expects the live screen at once: the intro's walk needs `fillXtream` and `toStartButton`, then `who/start/0`. Add the file to `.github/scripts/e2e-parts.mjs`.
2. The engine walks run the store build, which always shows the intro: a step after "OK on "Start watching"" in `tools/engines/src/onboarding.ts` (line 647) and `backup-walk.ts` (line 137; `code-walk.ts` line 246 uses it, with "Not now"), and their tests. Then `pnpm build:tv` and `pnpm verify:engines --self-test`.
3. `e2e/start-throttled.spec.ts` got the intro's key press and was not run: `--project throttled --no-deps`.
4. e2e text-fit; `sync-tvs-api` (e2e:web).
5. Mutants for F5 and F6 (`who.ts`, `WhoApp.tsx`, `avatars.tsx`, `viewers-page.ts`, main's `introDue` and `finish`, `viewers.ts`, `sync-viewers.ts`). Last list as a model: `<rd>/mutants-96v.py`.
6. architecture.md "Built in step 96w".
7. The PR (CLAUDE.md "Definition of done" item 2), then 96x, 96y, 96z.

Look at the intro on screen before the PR: nobody has seen it drawn yet (the "Me" tile's circle shows "1").
Query worker: 149.4 of 150 KB.

Omar's open items and press-these-keys: `git show 82309e78:HANDOVER.md`. Keys for 96w (`pnpm dev`): `?intro=on` and set up a source, "Start watching" → the intro; Settings › Profiles › a profile › Picture.
