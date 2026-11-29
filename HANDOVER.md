# Lablo IPTV: relay leg 196 opening prompt (written by leg 195, 2026-11-29)

You are leg 196 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–194** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f and 67a–67d. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 350 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 195 (this one) refined step 68, then built and merged 68a, "Reminders in the data"** (PLAN-2 §6.7). **68a is ticked.**
  - **Refined** (RELAY's block "Refined in leg 195" under step 68):
    - a reminder is `{ key, start, end, title }`: the live channel's ContentKey (never its number), the programme's start and end in UTC epoch minutes, and its title (at most 200 code units);
    - `end` was added to PLAN's fields, so a programme on air can still be told;
    - past ones (the programme has ended) are left out of every read and dropped by every edit that changes something; an edit that changes nothing writes nothing;
    - at 100 an add is refused; reminders are kept by start, then key;
    - a removed source takes its reminders; the backup sends them whole (a key never holds a login).
  - **68b split** into **68b1** (Remind me and the alert clock) and **68b2** (the Reminders page). **68b1 was refined while CI ran** (its block "Refined in leg 195"); check it against the code before building.
  - **Built:**
    - `packages/data/src/reminders.ts`;
    - the profile's optional `reminders` field and its `reminder` edit (no version bump: the profile stays at 9);
    - source removal takes a source's reminders;
    - the backup: `check-backup`'s no-logins profile keeps a reminder, and `e2e/backup-api.spec.ts` (en) finds the titles only inside the opened envelope.
  - **PR #231, merged as `9601a09`** (green on the first run). Tests: reminders +24, source-removal (5 pins), query-service +1, check-backup (+1 pin). Mutation: 27/27 on the first pass.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **No TV answered** (the LG timed out; the PC is on 192.168.1.x, not the Samsung's hotspot): **66g and 67e stay open** (`[needs TV]`).
- **Next: step 68b1, "Remind me" and the alert clock** (phase 14, PLAN-2 §6.7). It is a full UI step: build it alone in this leg.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 68** in full: its "Refined in leg 195" block, 68a's "Built in leg 195", and **68b1's own "Refined in leg 195" block**;
   - 67e (`[needs TV]`), 66g (`[needs TV]`);
   - the last progress rows (legs 194 and 195).
2. **docs/PLAN-2.md §6.7** (Reminders and Follow my team).
3. **docs/architecture.md:** "Built in step 68a", "Built in step 62a" (the alert host).
4. **For 68b1** (grep; line numbers drift):
   - `packages/data/src/reminders.ts` (`remindersOf`, `ReminderChange`, `MAX_REMINDERS`), exported from `@lablo/data/client`;
   - `apps/tv/src/guide/programme-details.ts` (`DetailsTarget` holds key, start, end and title in the grid's minutes; `detailsActions`), `ProgrammeDialog.tsx`, `guide-state.ts`, and its tests;
   - `apps/tv/src/alerts/alert-host.ts` (`AlertSpec`: id, priority, actions, text, until; `show` returns `{ answer, close }`); `main.tsx`'s `createAlertHost` (about line 351);
   - `e2e/alerts.ts` (`pushAlert`, `REMINDER`, `expectShown`, `expectAnswer`); `e2e/text-fit.spec.ts`;
   - `apps/tv/src/data/engine.ts` (`profile`, `editProfile`, `itemsByKey`);
   - how the guide plays a channel (`options.watch` in programme-details) and how main plays a channel found by key.
5. **Memory:** iptv-ui-test-gotchas (legs 190–194), iptv-data-layer-test-gotchas (leg 195), iptv-i18n-on-demand, iptv-store-build-test-copy, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, mutation-script-windows, iptv-tv-bundle-polyfills, iptv-text-fit-check, iptv-tv-autonomous-muted, iptv-relay-overlap-ci, iptv-mock-provider-gotchas (the guide's pinned clock).

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `eebf5f0` (RELAY tick 68a, 68b1 refined, leg 195's row), `9601a09` (PR #231's merge), `f8c2737` (68a).
   - `origin/main` is `9601a09`; `origin/relay/iptv-20261101-214120` is `f8c2737` (the two docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g/67e, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, run 66g's list, then 67e's box checks (the box's place and size, black flashes on OK and Back, the 4:3 mode, moving fast), 67c1's OK/Back on AVPlay and webOS's `<video>` plane, 67c2's off switch, and 67d2's rest (the sleep timer at 30 minutes is the quickest). Otherwise go on.
3. **Step 68b1.**
   - First check 68b1's refine against the code; write any change into the block ("Checked in leg 196").
   - The refine's proposal: a reminder alerts once, so any answer but `replaced` removes it. On-air reminders alert at start-up ("On now").
   - Then build with tests first:
     - the dialog's actions (`remind` first and focused for a programme to come; "Don't remind me" when its reminder exists; the cap's line);
     - the alert clock (`apps/tv/src/reminders/reminder-clock.ts`) with a fake timer;
     - the alert's words in en/ar.
   - Then e2e en/ar with `page.clock` (OK on a programme to come, Remind me, a jump to a minute before, the alert, Watch plays it, Dismiss removes it); the text-fit check for the new button and the alert at both sizes; a "press these keys" list; mutation with the list written first.
   - **Before CI, grep `e2e/` for long clock jumps** (`fastForward('0[4-9]`, `fastForward('1[0-9]`): a reminder alert may now show after a jump if a spec stores a reminder (none do yet). The jumps are in favourites.spec, refresh.spec, storage-full.spec, still-watching.spec, text-fit.spec and live-preview-rest.spec.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `9601a09..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`; wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep `✘`), and the trace (`gh run download <run> --name playwright-report-N`); a known flake (memory iptv-ci-media-ffmpeg-apt): public again, `gh run rerun <run> --failed`; a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick the step, add the leg's row, commit.
   - **The 3 riskiest changes** go in the final report (standing merge rule).
5. **After 68b1:** 68b2 (the Reminders page in a lazy file), then 68c (the guide scan), 68d (My teams), 68e (Remind me of all, maybe with 68f), 68g `[needs TV]`.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `eebf5f0` (RELAY tick 68a, 68b1 refined, leg 195's row) on `9601a09` (PR #231's merge) on `f8c2737` (68a) on `b1611a3` (leg 194's handover).
  - The remote branch is at `f8c2737`; `origin/main` at `9601a09`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 195 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 195's build of 68a;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate68a.py`, `mutate68a-list.md` (with results), `mutate68a-unit.log`;
    - leg 195's logs: `e2e68a-backup-api.log`, `test68a.log`, `lint68a.log`, `typecheck68a.log`, `build68a.log`;
    - the earlier runners (`mutate63a.py` is the base; `mutate67c1.py`…`mutate68a.py` load it), the 21L tools, `artifacts/probe61c/`; `67b-ui.patch` and `67b2-draft/` (applied long ago: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 195):**
  - on CI: PR #231's first run green (9 checks: engines chrome68 10m26s, media 16m21s, e2e 8m38s and 13m28s, throttled 2m13s), merged;
  - locally: lint, typecheck; `pnpm test` 10,203 passed (386 files); `e2e:web` backup-api (en, ar); mutation 27/27; `build:tv`: main.js Tizen 443.1 KB (unchanged), webOS 429.3, settings.js 154.5, ar.js 52.5, query worker 110.2 (+1.6), ingest 101.8.
- **Not verified:**
  - **Reminders on screen:** nothing reads them yet (68b1).
  - **On the TVs:** 67b, 67c1, 67c2 and 67d2 on AVPlay and webOS's `<video>` plane (whether the hole shows the picture, whether `setDisplayRect` moves it without a flash on OK and Back: 67e). Also everything since step 61, 66c–66f and 66g's whole list.
  - **Whether the TV's own screensaver comes** once a rested preview stops.
  - **Real providers:**
    - **HLS sessions:** the mock counts only live `.ts` against `max_connections`. Real panels may count an HLS session for a while after its last segment, so a move from an HLS preview to another channel could be refused on a one-connection account (67e and real providers; the same applies to zapping since v1);
    - archive lag and refusals, paused live connections.
  - **Pointer users (LG Magic Remote):** pointer moves and the wheel don't count as keys for "Still watching?" or a preview's rest; a click is untested on a TV.
  - **Against the real services (step 34):** R2, Upstash, R2's CORS, a phone's upload.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A new optional profile field touches five places:**
  - its module (a reader that copies field by field, imports nothing at run time);
  - `profile.ts` (the type, the `ProfileEdit` kind, the branch in `applyProfileEdit` that deletes the field when empty);
  - `source-removal.ts`, when it names a source by key;
  - `index.ts` and `client.ts` exports;
  - the backup checks: `check-backup`'s `KEPT_MARKERS` change is pinned by the `backupLeaks('{}')` string in `check-backup.test.ts`.
  - With no version bump, the version pins stay as they are.
- **`pnpm e2e:web --project=tv e2e/backup-api.spec.ts --workers=1`** with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef` runs locally in about 25 s against leg 182's `.next` and the Postgres container, and leaves no server behind.
- **Programme details exist only in the guide.** Search lists no programmes; 68d's matches will open the same dialog.
- **`DetailsTarget`'s times are the grid's** (UTC minutes after the tvg-shift): a reminder made from it matches what the user saw.

**Leg 194, still true:**
- **A clock jump of 4+ hours with no key ends the live list's preview** (67d2). An e2e that jumps and then checks the box must see `live-preview-rested` (`data-reason="idle"`), then press INFO (`remote.press('INFO')`) and wait for `data-on="true"`. Grep `e2e/` for long jumps before CI.
- **`page.clock.install()` works mid-test** when a `page.goto` follows: keep such a step last (a page clock hours ahead of the mock shifts the guide and the archive's edge).
- **Text-fit's walk ends with the player**; a step after it starts from `player/…`.
- **The sleep timer row** is Settings › Player's row 6 (`player-settings-sleep`); `next` (RIGHT, LEFT in Arabic) steps it to 30.
- **One background CI watcher only.**

**Leg 193, still true:**
- **A one-connection provider in an e2e:** `mock({ fixture: { ...f, accounts: f.accounts.map(...maxConnections: 1) }, media: new PlaceholderMedia({ liveIntervalMs: 20 }) })` with `f = loadServerFixture()`. Only live `.ts` counts (HLS never). Time an aborted endless stream with `reply.raw.once('close')` in `onRequest`.
- **Desktop Chromium holds a live `.ts` for about 250 ms**, then the ladder goes to `.m3u8`.
- **The list's first preview can start before `settled(root)`:** take a request log's count at the test's start.
- **Seeded walks:** use the LCG's high bits (`Math.floor(seed / 65536) % n`).
- **Python patch scripts:** Write the script (a bash heredoc can mangle a `\'`), `newline=""`, and assert each search string occurs once.

**Leg 192, still true:**
- **`openSettings` (e2e/settings-rows.ts) presses UP once and expects the header:** call it from the list's row 0.
- **`html[data-preview]` is absent, not `off`, until a preview has run since the start.**
- **Settings › Player has 10 rows:** "Still watching?" is row 5, the sleep timer row 6, "Preview while browsing" row 8, "Accessibility" row 9.
- **A fast e2e kill can be real:** always do the control run. Never run mutation while a local e2e runs.

**Leg 191, still true:**
- **Ask an app callback that reads "what is on top" only after the screen pops.**
- **A Preact component that reads plain data repaints only when one of its signals changes:** `PreviewColumn` reads `live.version.value`.
- **The port 9 specs see a resting preview on slow CI runs:** `toRail` or a filter.
- **BACK keeps a live stream playing in the box** (with previews on): a spec that checks "stopped" after Back must go to the rail first.
- **Reading a CI failure:** `gh run download <run> --repo Omarmarei/Lablo --name playwright-report-N --dir <tmp>`, unzip the test's `trace.zip`, line up the `console` event's time with the `before` actions in `1-trace.trace`.

**Leg 190, still true:**
- **A preview starts 600 ms after any rest on the live list, in every e2e** (with the setting on, the default). A spec that changes the provider under it: move the focus to the rail first.
- **The preview's state can satisfy the player's `data-container`/`data-plays` before the player's own request reaches the mock:** poll the request log.
- **With the default e2e mock (4 KB live TS), the synthetic live stream opens for about 44 s** before it fails. To fail fast, 404 a stream with a scenario.
- **The live screen isn't painted while the player is open.**
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **Mutation via e2e:** never run another e2e, `pnpm test`, lint or typecheck while it runs; wait for its `DONE` line.

**Legs 185–189, still true:**
- **A test that names a constant the code doesn't export yet can hang vitest for good:** add stubs first (leg 195 did: a stub module, then the tests). A hung vitest: `taskkill /PID <its pnpm pid> /T /F`.
- **A catalog refresh first shows the new list at the old focus index** until `findRow` moves the focus.
- **The player's shared `seq`:** anything that bumps it while the player is open drops the player's own pending row load or seek.
- **The controller's first play logs `stop` before `load`.** `await player.stop()` under `FakeClock` never settles: `void player.stop(); await clock.advance(100);`.
- **A manual clock hides "the keys take time".**
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists** (the details' `DETAILS_SCREEN` is one).

**Older, still true:**
- **The mock's archives stop at now** (66a): for a programme on air use `mock({ now: () => NOW + 10 * MINUTE })`.
- **A check shows `pending | 0` while its job is `in_progress`.**
- **CI scope:** an `apps/tv/src/player` or `packages/player` source change runs engines (chrome68) and media; an `e2e/` change runs every e2e job; a `packages/data` change ran all 9 (leg 195).
- **The Arabic catalog test refuses Latin letters**, and a plural in Arabic needs one in English too.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Mutation:** a test that computes with a constant can't kill a changed constant; never wrap a mutation script in an outer `timeout`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e or a mutation run is going.
- **A calibrated budget must sit below CI's 3× too.**
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`** (the alert host has its own root: use `e2e/alerts.ts`).
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; CSS `min()`/`max()`.
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Map`, Preact `effect`/`computed`, CSS `calc()`.
  - Write ES2019, with UI text from the catalogs.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs.
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone first.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow, row heights or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker).
- **Budgets now:**
  - Tizen main.js 443.1 of 500 KB (webOS 429.3);
  - settings.js 154.5 of 200;
  - ar.js 52.5 of 200;
  - workers: query 110.2, pair 107.0, backup 103.7, config 102.3, ingest 101.8, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–16 min (media is last). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value.
- **No team, league or broadcaster names** in the app, the tests or the store copy (68f's rule, PLAN-2 §6.7): use neutral programme titles in tests.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g and 67e are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Leg 195's calls (reversible, none blocking):**
  - a reminder keeps `end` as well as PLAN's key, start and title; a reminder is past once its programme has ended;
  - the channel by its key, with no re-matching (a reminder lives at most 7 days);
  - the 100 cap refuses (it doesn't drop the oldest);
  - an edit that changes nothing writes nothing (so the past ones go only with a change; reads leave them out anyway);
  - 68b split into 68b1 and 68b2; 68f may join 68e's leg;
  - 68b1's proposals: "Remind me" only in the guide's details, first and focused for a programme to come; a reminder alerts once (any answer but `replaced` removes it); a programme on air at start-up alerts at once.
- **Leg 194's calls:** the preview's rest count lives in the player's guard; the sleep timer's end also ends a preview; no prompt over the list; any key brings it back; the line reuses the prompt's words.
- **Leg 193's calls:** 67d split into 67d1 and 67d2; a preview keeps the whole retry ladder; previews still report `play_result`.
- **Leg 192's calls:** "Preview while browsing" in Settings › Player (row 9 of 10), on by default; off = the full-width list with its next column, and Back stops the stream.
- **Leg 191's calls:** OK takes over only a still-on stream whose row request is unchanged; BACK alone keeps the stream, only for a live stream of a list row; adult never previews; radio, adult and locked rows show a plain panel.
- **Leg 190's and 67b's calls (reversible):** names cut before badges; the gate's stop ends a preview; 640×360 at the list's inline end; 600 ms of rest; previews aren't in `plays`; a failure is a line in the box; no preview under the gate.
- **66f–66c's calls (reversible):** as in RELAY's rows 184–187.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (and 68f's wording limits).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none. Step 34's call.
- **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`): constants; Omar can change them.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers.

## Checks for Omar
1. **68a:** nothing to press yet. Reminders live only in the profile; 68b1 brings a keys list.
2. **Press these keys for 67d2** (`pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it):
   - Settings › Player, DOWN to "Sleep timer" (the seventh row), RIGHT once: "30 minutes". Back twice, DOWN to the list.
   - Rest on a channel: the box plays it. Leave the remote alone for 30 minutes: the box empties and says "The sleep timer has ended. Press any button to play it again."
   - Press any button (DOWN, or `i`): the line goes at once, and after a moment the focused channel plays again.
   - The no-key end is the same after "Still watching?"'s hours (Settings › Player, sixth row: 2 hours is the shortest), with "No button has been pressed for a while. Press any button to play it again."
   - OK, then Back: the channel goes on in the box; it ends after the same hours with no key.
   - `?locale=ar-SA`: the same, mirrored (LEFT steps the sleep timer to 30).
3. **Press these keys for 67d1:**
   - On the live list, hold DOWN for a few seconds: nothing plays in the box while the focus moves; let go, and after a moment the channel you stopped on plays.
   - Press CH− (PageDown) a dozen times quickly: the same, once the rows you land on have their names.
   - OK, then Back: the same channel goes on in the box; LEFT to the rail (RIGHT in Arabic): the box empties and nothing plays.
4. **Press these keys for 67c2:**
   - Settings › Player, DOWN to "Preview while browsing" (the ninth row): On. LEFT: Off.
   - Back twice to the list: the list fills the width, each row ends with "Next · …"; rest on a channel: no box, nothing plays.
   - OK: the channel plays full screen; Back: the list, the stream stopped.
   - Settings › Player › "Preview while browsing", OK: On. Back to the list: the box beside the list, and after a moment the channel plays in it (with `pnpm mock:media` run once).
5. **Press these keys for 67c1** (`pnpm mock:media` once, then `pnpm mock` and `pnpm dev`):
   - Rest on "Lablo Test 1 SMPTE": the colour bars play in the box.
   - OK: full screen at once, the bars moving on with no black gap or restart.
   - Back: the list, the bars still moving in the box at once (no wait).
   - LEFT to the rail at once: the box empties.
   - DOWN to "Lablo Radio Test": no preview; the box stays a panel, with its name, now and next under it.
   - Settings › Parental control: unlock with your PIN, open the 18+ group: its channel doesn't preview; OK plays it.
   - `?locale=ar-SA`: the same, the box on the left (RIGHT to the rail).
6. **Press these keys for 67b2:** rest on "Lablo Test 1 SMPTE" (the box plays, the screen dark around it); DOWN quickly through a few rows (nothing plays until you stop); Settings › Player › Accessibility › Larger text (long names end in "…", the "Catch-up" badges stay whole).
7. **Press these keys for 66f** (`pnpm mock:media` once, then `pnpm mock --scenario catchup-lag` and `pnpm dev`): on "Lablo Test 1 SMPTE" live, in the first half of a minute: `i`, then LEFT: after a few seconds the picture plays from about 2–3 minutes back ("2 min behind live", "Go live"), with no error card. More detail in RELAY's row 187.
8. **Press these keys for 66e, 66d and 66c:** `r` shows the seek bar with "5 min behind live" and "Go live"; Space pauses with "1 min behind live"; "Start over" at the end of the programme's line (RIGHT six times; LEFT in Arabic). More detail in RELAY's rows 184–186.
9. **66a (nothing on screen):** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now.
10. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files. Then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
11. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
12. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows a speed with "Fast enough for 4K".
13. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query is `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
14. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
15. **On the real TVs (step 66g, 67e and what's open since 61):** install today's main on the LG and the Samsung, then open live (rest on a channel: does the box show the picture, with no flash as it moves? OK and Back: does the picture move without a black flash? "Preview while browsing" off: the full-width list; a rested preview: does the TV's screensaver come?), the guide, Settings and the player once; press PLAY/PAUSE on a live channel twice, then RW, then "Go live"; leave a pause for 10+ minutes and resume; switch to Arabic. A leg does it when a TV answers by itself.
16. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
17. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
18. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
19. **Audio Guidance** on an LG that offers it (part of step 86).
20. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", 66e's "انتقل إلى البث المباشر", 66f's "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر", 67b2's "تعذّر تشغيل هذه القناة هنا. اضغط «موافق» لفتحها.", 67c2's "المعاينة أثناء التصفح" / "تشغّل القناة المحددة في مربع بجانب القائمة", and 67d2's "لم يُضغط أي زر منذ مدة. اضغط أي زر لتشغيلها مجددًا." / "انتهى مؤقّت النوم. اضغط أي زر لتشغيلها مجددًا.".
21. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec;
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names are `DATABASE_URL`, `R2_ACCOUNT_ID` (read at build too), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 token, Object Read & Write on the pairing bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `LABLO_RATE_SECRET` (32+ characters). Also a second, public R2 bucket on a custom domain for the speed file and the test stream. He puts the values in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them).
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry (step 86's list already does). The speed test downloads up to 25 MB per check: worth a line in the help text.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-one CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters; `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
