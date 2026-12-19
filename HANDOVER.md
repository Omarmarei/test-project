# Lablo IPTV: relay leg 700, fix PR #121 (CI failed: android-emulator (phone 36)); 103a2b half done, uncommitted
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #121 (step 103a2a) failed CI**: `android-emulator (phone 36)` and so `gate`. The watcher made the repo private again. Head `fc8caa36`; body `<rd>/pr-103a2a.md`.
- Local only: the handover commits (HANDOVER.md), not pushed.
- **Uncommitted: 103a2b's work (24 files)**, also saved as `<rd>/103a2b-wip.patch` (`git diff` of the worktree). Keep it out of the fix: fix on the PR head with `<rd>/fix-on-head.sh` (memory `relay-fix-under-local-handover`), then re-apply/keep the work tree as it is.

## Do next
1. **Fix PR #121.** `gh run view --log-failed` on the failed `android-emulator (phone 36)` job (repo private: `gh` works). 103a2a changed the touch setup screens (no phone row on a phone, form/failed/done on touch, tokens.css `.is-editing`); the phone emulator walk probably expects the old source rows or a screen. Real failure → fix on the head; a timing flake → re-run (CI retries once already). Then secrets scan, flip public, push, re-arm: `relay.py pr --run iptv-20261101-214120 --number 121 --feature "Setup's source, form, failed and done screens on touch (step 103a2a)" --min-checks 24 --private-after --deploy-status --health-url https://lablo.net/v1/health --pr-repo Omarmarei/test-project`. When merged: fetch, merge `origin/main`, live check (health 200, repo private, both Vercel statuses on the merge commit), `python -I "<rd>/repo_watch.py"`, a "Merged" line under 103a2a in RELAY.md and a progress row.
2. **Finish 103a2b** (RELAY.md: grep `103a2b.`). Done in the uncommitted work (unit tests pass, lint clean, typecheck green, the e2e `touch-setup.touch.ts` "an M3U file on the phone" test passes, screenshot `touch-setup-source-file-360x800.png` looked at):
   - platform-api: `PickedFile`, optional `TouchScreen.pickFile`.
   - platform-android: bridge `pickFile(): boolean`, `file` event, `parsePickedFile`, `touchScreen()` helper; one picker at a time. Tests in index.test.ts and bridge-wire.test.ts (reads ShellRulesTest's pinned JSON).
   - Kotlin: `ShellRules.FILE_PATH`/`fileUrl`/`pickedJson`/`isPickedFile` (+ `ShellRulesTest.servesThePickedFileOnThePagesOwnOrigin`); MainActivity `pickFile` (refused on a television), `onActivityResult` (OpenableColumns name/size, random id), `shouldInterceptRequest` serves `https://appassets.androidplatform.net/file/?id=<id>` from `contentResolver.openInputStream` (404 for an old id). **Kotlin test and Android lint not run yet.**
   - data: `fetchedFileFeed(url, size, transport)` in file-feed.ts (exported from client.ts): fetch, non-200 → `IngestError('file')`, body served on a MessageChannel by `serveFileFrames`.
   - onboarding-state: row `'file'` after the types (`sourceRows(pairing, restore, file)`), `pickedName`, `pickedDraft` (m3u-file draft, feed failure → `LoadError('file')`), `pickSource` (drops a late pick), `Onboarding.pickFile`; words `onboarding.file`/`fileHint` in en-onboarding.ts, ar, fr, es. Dev fake: `devPickFile` (file `<input>`, `blob:` URL) in dev-touch.ts, wired in platform.ts.
   - Tests updated: android-tv-checklist (TV-WB allows exactly the picker), engines-backup (rows probe).
   **Left, in order:**
   a. **Samsung main.js is over budget: 501.3 KB of 500** (was 499.8). Folding `pickFile` with `__PLATFORM__` in onboarding-state cut 2.7 → 1.5 KB over, so something else still lands in tizen main.js: `FileError` and "broke off" are now in `dist/tv/tizen/main.js` — file-feed.ts now imports file-frames.ts, and client.ts's `export { fetchedFileFeed }` pulls file-feed/file-frames into main (data has no `sideEffects: false`). Likely fix: move `fetchedFileFeed` to its own module (e.g. `packages/data/src/picked-file.ts`) imported by a data subpath (`@lablo/data/picked-file`: package.json `exports` + eslint entry-point allow-list), not via client.ts; keep file-feed.ts as it was. Rebuild, confirm 499.8 KB and grep main.js for `FileError`.
   b. `pnpm test` whole, `pnpm build:tv`, the touch e2e spec and chromium `onboarding`; Kotlin `ShellRulesTest` + Android lint (memory `iptv-touch-app-103a`, `iptv-android-build-101a`); emulator check of the picker if feasible; mutation list (`<rd>/mutants-103a2b.py`).
   c. Tick 103a2b, a "Done" note with bytes and checks, progress row, commit, PR (after #121 merges).
3. Then 103a3 (restore by code, PIN at done, text-fit, emulator walk).

## Gotchas found this leg
- The failed screen's "Edit details" for a picked file pops back to the source list (fine); "Try again" re-fetches the same id (the shell keeps the last pick).
- `toContainText` on a row label with `{format}` fails on bidi isolate marks: match the plain part.

## For Omar (nothing blocks)
- Unchanged from leg 689's list (`next-670.md` beside this file and `Lablo-docs/omar-checklist.md` §2). The look question (§2 Android 3) is still open.
