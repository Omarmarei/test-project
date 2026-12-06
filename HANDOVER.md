# Lablo IPTV: relay leg 348 opening prompt (written by leg 347, 2026-12-06)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-346** did every step up to 81b. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 347 (this one): 81c refined and split into 81c1-81c3; 81c1 done.** PR #365 merged as `122ac5e` (the first run 8 passed, `relay` and `media` skipped). The tick and log row 347 are in `b8adac3`.
  - **Why a split and a lazy file:** main.js had 0.4 KB left (499.6 of 500 KB on Tizen). The pairing screen can't be the lever any more: licence.js and remote.js reach its QR drawing and checks, which must stay in main.
  - **81c1 built `startup.js`**, a lazy file for the screens that run only before the live screen:
    - It holds `apps/tv/src/startup/` (entry `startup.ts`, `openStartup()` giving `{ createBackupStart, BackupStartApp }`) and the two backup files where they were (`backup/backup-start.ts`, `backup/BackupStartApp.tsx`). `APP_LAZY` has its sixth line.
    - Main keeps `apps/tv/src/lazy/startup-file.ts` (`loadStartup()`, the `import()`) and main.tsx's `backupStart(into, options, fallback)` (line ~1449), which both `startRestored` and `startWithoutProfile` use.
    - **No loading screen:** the start's spinner stays up while it loads. A failed load falls back: no profile goes to onboarding (the look-up flag down), a restored profile to the live screen as after "Continue".
    - **Sizes:** main.js 499.6 → **494.7 KB** on Tizen (487.5 → 482.7 on webOS), so **5.3 KB is left** for 81c2-81f. startup.js 5.2 KB of 200.
  - **The settled design for 81c2-81c3** is in RELAY lines 4104-4118 (read it, don't re-decide it). In short:
    - The picker comes at each start that goes to the live screen when the stored profile has more than one viewer (main checks the raw `viewers` length; startup.js reads `viewersOf`).
    - It comes after the profile read and after "Welcome back", before the live screen, in a root of its own, in the profile's language and with Larger text applied.
    - **A pick** calls `setViewer(id)`. On `ok`, `profile()` is read again and the start goes on with that view. On `pin`, it shows a PIN pad (a `createParental` of its own whose `checkPin` is `setViewer(id, pin)`). On `no-viewer` or Back, the start goes on as the viewer stored.
    - **A switch from Settings or the header starts the app again** (as parental's restart, on the address without `restored=1`), and the start asks. So main needs no re-read code.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.
- **Next: 81c2, the picker at start** (RELAY line 4117).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 4104-4118** (81c's refinement, 81c1's notes, 81c2 and 81c3).
2. **The start in main:**
   - `apps/tv/src/main.tsx` lines 1393-1480: `startWith`, `startRestored`, `backupStart`, `startWithoutProfile`.
   - Line 1376: onboarding's own pad, `pad: (nav) => createParental({ nav, engine: data, changed: () => undefined, restart: () => location.reload() })`. This is the model for the picker's pad.
   - `apps/tv/src/startup/startup.ts` and `apps/tv/src/lazy/startup-file.ts` (both short).
3. **The model for the picker's root app:** `apps/tv/src/backup/BackupStartApp.tsx` (164 lines): `platform.info` → `loadLanguage('ar')` → `appI18n(startLocale(tv, picked))`, `<html lang dir>`, `connectRemote`, the spinner. Also `apps/tv/src/onboarding/OnboardingApp.tsx` line 313, which renders `PinPadScreen` when `focus.screen === PIN_SCREEN`.
4. **The query API:**
   - `packages/data/src/query-service.ts`: `ViewerAnswer` (line ~416), and `viewer()`/`setViewer()` (lines ~1338-1390).
   - `packages/data/src/viewers.ts`: `viewersOf` (line ~155), `Viewer` (lines 58-81), `VIEWER_COLOURS` (8), `MAIN_VIEWER`, `VIEWER_KEY` (`'viewer'` in the `kv` store).
5. **The TV engine:** `apps/tv/src/data/engine.ts` lines 1335-1360 (`unlock`, `checkPin`, `lockState`). The `viewer()` and `setViewer(id, pin?)` wrappers go beside them; `setViewer`'s RPC takes `{ id, pin? }`.
6. **The parental pad:** `apps/tv/src/parental/parental.ts` lines 60-115 (`ParentalEngine`, `ParentalOptions`, `ask`) and `check` (line ~218: a `check` purpose calls `engine.checkPin`; `ok`, `wrong` and `wait` show on the pad; `no-pin` closes it and opens the no-PIN dialog).
7. **Memory for UI work:**
   - `iptv-i18n-on-demand`: a lazy file's English part. Follow `en-remote.ts`: `addEnglish` when the file opens, `MessageKey`, `ENGLISH`, `test/vitest-setup.ts`, and the `holder` map in `en-licence.test.ts`.
   - `iptv-store-build-test-copy`: leg 347's startup.js notes.
   - `iptv-ui-test-gotchas`.
   - `iptv-text-fit-check`.
   - `iptv-css-pipeline-gotchas`: physical CSS only, no flex gap on 53-68.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `b8adac3`, `122ac5e`.
   - `origin/main` is `122ac5e`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Build 81c2 test-first.** Each piece in order:
   - **Engine wrappers:** `viewer()` and `setViewer(id, pin?)` in engine.ts.
   - **The picker's state** in `apps/tv/src/startup/`: tiles from `viewersOf`, focus on the stored viewer, LEFT/RIGHT, OK picks, Back keeps the viewer. On `pin`, its own `createParental` whose `checkPin` maps `setViewer(id, pin)` to an `UnlockAnswer`.
   - **The picker's view** and its CSS: a colour circle with the name's first letter, the name (`null` is "Viewer {n}" by its place), and "Kids" on a kids viewer.
   - **Words:** `en-viewers.ts` (English) and ar.ts (Arabic).
   - **`openStartup`** gives the picker too.
   - **main.tsx's start:** the loads at the top of `startWith` (memory, appearance, progress…) run first, so Larger text applies to the picker. Then the picker, when the raw `viewers` length is over 1 and the start goes to the live screen. Then the rest of `startWith` with the picked profile.
3. **The e2e and the text-fit:**
   - Seed viewers with `e2e/profile-edit.ts`'s `restartWith` (`viewers: [...]`). For the `kv` record `viewer`, write a small helper like `writeProfile`, on the `kv` store.
   - The cases: two viewers ask; one viewer doesn't; a pick shows that viewer's favourites; kids to adult asks the PIN (wrong, then right); Back keeps the viewer.
   - Text-fit: en and ar, at both sizes.
4. **Then** mutation (list written first), the docs (ADR-014's "The start's screens" names the picker; architecture.md §4 item 10), and the PR routine below. Measure main.js (memory says a picker host costs about 0.3 KB of main).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed.
  - Newest first: this handover's commit, `b8adac3` (tick and row 347), `122ac5e` (PR #365's merge), `7320951` (81c1's code and the refinement), `ea047be` (leg 346's handover).
- **origin/main** is `122ac5e`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:**
  - Docker's `lablo-web-postgres-1` is up, and both local databases have every migration.
  - **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at 81c1's code), `apps/web/.next`, `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 81c1 in CI (PR #365: unit, lint, both e2e shards, throttled, engines (the backup walk loads startup.js through the AMD loader on Chromium 68), web).
  - Locally: typecheck (exit 0), lint on the changed files, the TV build's budgets, all 15,175 unit tests, rights-names, the secrets scan.
  - e2e: 32 (backup, resume, tv-bundle, backup-code/-logins/-logins-xa/-settings, settings-loading, licence-reinstall).
  - Mutation: 13 of 13 killed (6 unit, 7 e2e), and the control survived.
- **Not started:** 81c2, 81c3, 81d-81h.
- **Migrations and deploys:** none. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (347):**
- **main.js has 5.3 KB** (494.7 of 500 on Tizen). Measure before and after each main change.
- **Measure a module's cost before moving it:** an esbuild API script with a plugin that marks everything outside the chosen files external (memory `iptv-tv-bundle-polyfills`, leg 347). It read 6.2 KB where the build freed 4.9.
- **A lazy file's fallback is tested in the dev server** with `page.route(/\/src\/startup\/startup\.ts(\?.*)?$/, (r) => r.abort())`. Chromium logs "Failed to load resource", so filter it from `trackErrors`.
- **The last channel (`player.last`) is the TV's own, not a viewer's.** After a pick, the start resumes the TV's last channel, which another viewer may have watched. For a kids viewer the resume check (`itemsByKey`) goes through the worker's kids locks, so a channel outside its allow-list doesn't play. Keep that in mind in 81c2's e2e.
- **`?restored=1` stays in the address after a restore**, and a plain `location.reload()` would show "Welcome back" again. 81c3's restart must navigate to the address without it (a small helper beside `restartUrl` in `apps/tv/src/data/params.ts`).
- **The player element (`data-testid="player"`) exists only while the player is over the live screen.** `toHaveCount(0)` says it isn't open.
- **A test title in single quotes can't hold an apostrophe** (esbuild's transform fails the whole file).
- **The mutation script pattern** (`$CLAUDE_JOB_DIR/tmp/mut-81c1.mjs`, gone with the job):
  - Mutants are `[label, file, old, new, kind, tests]` with an exact-once check, written back in `finally`.
  - Unit mutants run vitest with `--reporter=json --outputFile=…` and read `assertionResults`.
  - e2e mutants run `npx.cmd playwright test <spec>` (a whole spec each) and read the `N) [chromium] › …` lines.

**Still true from earlier legs** (full lists: `git show 43f04a7:HANDOVER.md`, `git show 0f42aad:HANDOVER.md`):
- **The query worker is 139.4 of 150 KB, and the sync worker has about 5 KB left for 81g.** settings.js is 190.9 of 200 KB. Measure early.
- **A worker's size follows every module it imports.** Before adding to `source-removal.ts`, `profile.ts` or `viewers.ts`, grep which workers import it.
- **Main must not import `viewers.ts`'s readers** (bytes): read the raw `doc.viewers` length in main, and `viewersOf` in startup.js.
- **A fresh `QueryService` hasn't loaded until a read calls `ensureLoaded`.** `setViewer` and `editProfile` don't load.
- **`profile()` serves the active viewer's view** (`asViewer`). Its `viewers` array is still there; `viewers[0].data` holds the main viewer's data while viewing as another.
- **Viewer data from `viewersOf`/`eachViewer` are copies:** assert them with `toEqual`. In tests, read the stored document raw with `storedProfileDoc(db)`.
- **CI's `verify (lint)` runs every package's typecheck.** Run `pnpm typecheck` after the last edit, test files included.
- **Your TVs asks a set parental PIN first** (`seats.ts` `open`). **The rail draws one chip per favourites list.**
- Run e2e:web as `pnpm e2e:web --project=tv e2e/<spec>`. One test alone runs by `file:line`.
- **Never edit TV sources while an e2e runs** (Vite reloads). `packages/*` count as TV sources.
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread in new code.
- **Load flakes:** `test/tv-data-engine-extras.test.ts` and `relay-check.test.ts` have each failed once under the full suite's load. Rerun one alone before chasing it.
- **CI flakes:** `verify (unit)`'s extras, and e2e 1/2's `config-blocklist-play`. Wait for the run to end, then `gh run rerun <run> --failed`.
- **CI times:** a TV PR shows 10 checks (~17-25 min). This leg's took 17 min.
- **Polling CI:** write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq '.[] | "\(.bucket) \(.name)"'`, 60 s rounds, 9 a call, stopping when nothing is pending. There's no `jq` or `rev` on this PC.
- **Editing:** Edit and Write only, never a heredoc (this leg slipped once, on a memory append). Multi-line patches go in a python script written with Write (`newline=""`) of exact-once replacements. Commit messages go through `git commit -F` with a job-tmp file. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **No real people's names in tests,** not even as viewer ids or names.
- **Prettier isn't a gate.** Lint is ESLint (`pnpm lint`).
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names (`npx vitest run test/rights-names.test.ts`) after `git add`.
- **While a PR's CI runs:** commit nothing new on the relay branch except a fix for that PR. After the merge, `git merge --ff-only origin/main`.
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD`. Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push while the repo is private.
  3. Flip it public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks.
  6. Merge on green: `gh pr merge <n> --merge`.
  7. Confirm no run is in progress or queued, then flip private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is the sync spec's; the next free one is 10.237);
  - no rights-holder names;
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f, 80i and 81h wait (option C). The next Samsung smoke is due at leg 350, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added none. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
