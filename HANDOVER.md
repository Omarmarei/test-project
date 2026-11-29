# Lablo IPTV: relay leg 202 opening prompt (written by leg 201, 2026-11-29)

You are leg 202 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–200** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a, 68b1, 68b2, 68c, 68d1 and 68d2. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 420 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 201 (this one):**
  - **TVs:** the LG answered, the Samsung didn't (the PC is on 192.168.1.x, not Omar's hotspot). No TV check was run: the LG halves of 66g/67e/68g were done in leg 200; only an HLS archive on the LG is left there.
  - **Step 68e refined and split** (RELAY "Refined in leg 201" under 68e): **68e1** (the switch, the adds, the skips, main's runs) and **68e2** (the Home shelf "Coming up for you", with leg 201's open questions under it).
  - **Step 68e1 built and merged** (RELAY "Built in leg 201" under 68e1; architecture.md "Built in step 68e1"). **68e1 is ticked; 68e stays open for 68e2.**
    - **Data:** `Follow.remind` (`true`, absent = off) and the edit `{ op: 'remind', text, on }`; reminders' `{ op: 'auto', reminders, now }` (one write: each programme whose alert minute is still ahead, `REMINDER_AUTO_AHEAD_MS` 60 s; not reminded already; not skipped; soonest first; until `MAX_REMINDERS` 100); the profile's `reminderSkips` (`{ key, start }`: a remove of a programme whose alert minute is ahead keeps one; the user's add lifts it; at most `MAX_REMINDER_SKIPS` 100, in the order taken out, the first taken out goes past the cap; `reminderSkipsOf`, `reminderSkipsAfter`); a source's removal drops its skips; `check-backup` keeps a skip and a `remind`. `REMINDER_AUTO_MAX` (200) = what main sends at most.
    - **Main:** the reminder store's `addAll` (one `auto` edit, then a read: nothing shows before, only the worker knows the skips); `apps/tv/src/reminders/follow-reminders.ts` (`createFollowReminders`, `followCandidates`) runs after a refresh swapped a guide or a catalog in (`onGuides`, `onCatalog` in `startRefreshes`), when a switch turns on (the page's `host.remindAll`), and once after the start's first paint (next to `startExtras`); one at a time, asks meanwhile share one more run. `__LABLO_TEST__.remindFollows()` runs one.
    - **Settings › My teams:** a text's page is row 0 "Remind me of all" (On/Off, a line; a failure "Couldn't save it. Try again."), row 1 "Stop following", the matches from row 2 (`FOLLOW_REMIND_ROW`, `FOLLOW_STOP_ROW`, `FOLLOW_FIRST_MATCH`); with no match the focus starts on the switch. `page.reminds(text)`. Words `follows.remind`, `follows.on`/`off`, `follows.remindOffHint`/`remindOnHint`.
    - **Calls (reversible):** off stops the adds and the added reminders stay; Stop following takes the switch with the text; a match on air or within its alert minute is never auto-added; no "full" line when the cap stops the adds; the row shows no count.
  - **PR #237, merged as `797807a`** (green on the first run, 9/9). Mutation 63/63 unit, 3/3 e2e.
  - **Sizes:** main.js Tizen 452.4 → **455.3 KB**, webOS 438.7 → 441.6; settings.js 172.2 → **172.8 of 200**; ar.js 56.8; query worker 112.6 → 114.0; other workers unchanged.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: step 68e2, the Home shelf "Coming up for you"** (phase 14, PLAN-2 §6.7). Then 68f (wording and limits; small), 68g `[needs TV]` (Samsung), then step 69 (Ramadan and prayer pack).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 68**: "Refined in leg 195" (its 68e/68f notes), **68e's "Refined in leg 201"**, 68e1's "Built in leg 201", **68e2's "To refine first (leg 201's notes)"**, then 68f and 68g;
   - 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 200 and 201).
2. **docs/PLAN-2.md §6.7.**
3. **docs/architecture.md:** "Built in step 68e1", "Built in step 68d2", "Built in step 68d1", "Built in step 68b2", and §1.2's Home ("Built in step 28b1", 28b2).
4. **For 68e2** (grep; line numbers drift):
   - Home: `apps/tv/src/home/home-state.ts` (shelves `SHELF_ORDER` continue/channels/movies/series, `HOME_SHELF_MAX` 20, `shelfZone`, `readShelves`, `apply`, `keep`, `catalogChanged`, the poster loader), `HomeScreen.tsx` (`SHELF_TITLES`, `Tile` poster vs channel tiles), `home.css` (shelf heights 332/204 px; two shelves in view: `HOME_SHELVES`), `home-state.test.ts` (1,225 lines) and `home-screen.test.ts`;
   - main.tsx's `createHome({...})` and the guide's `detailsReminders`; `createDetails({ id })` in `apps/tv/src/guide/programme-details.ts` and `ProgrammeDialog.tsx` (68d2 reused them over My teams under `follow-programme`; LiveApp paints the guide for the screen id `programme`, so Home's dialog needs its own id);
   - the reminder store's `list` signal (main), `remindersOf`; the engine's `guideMatches`; `followsOf` (main has it now);
   - `apps/tv/src/live/LiveApp.tsx` (which screen ids paint Home);
   - `settings.use((file) => file.settings.follows?.open())` to open My teams from Home, if OK goes there.
5. **Memory:** iptv-ui-test-gotchas (legs 196–201), iptv-text-fit-check, iptv-tv-bundle-polyfills (leg 201), iptv-data-layer-test-gotchas (leg 201), iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, mutation-script-windows, iptv-tv-autonomous-muted, iptv-lg-tv-devmode, iptv-relay-overlap-ci, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `93ececb` (RELAY tick 68e1, leg 201's row), `797807a` (PR #237's merge), `44977c3` (68e1).
   - `origin/main` is `797807a`; `origin/relay/iptv-20261101-214120` is `44977c3` (the docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. On the LG only an HLS archive (66g) is left; 68d2/68e1 on a TV are unchecked (the LG has leg 200's 68d1 build). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box on AVPlay, 68g (`__LABLO_TEST__.scanGuides('news')` with a large guide; a reminder's alert over AVPlay), My teams with the own keyboard.
   - Otherwise go on.
3. **Step 68e2.**
   - **Refine first against the code above, and write "Refined in leg 202" under 68e2.** Leg 201's open questions: what it lists (the reminders to come, soonest first? the followed texts' matches merged by start? both?); its tile (Home has poster tiles 184x276 and channel tiles 264x148; a programme needs its channel's logo or name, its title, day and time: probably the channel tile with a caption, or a new programme tile); OK (the guide's details over Home under their own id, as 68d2 did over My teams; or My teams' text page); its place (first shelf?); read at each opening as the other shelves, and again when the reminders change; hidden with nothing to list; Home's two-shelves-in-view layout and `HOME_SHELVES`.
   - **Watch main.js:** Home is in main.js (455.3 of 500). Anything that can live in settings.js or a lazy file should.
   - Then tests first, e2e en/ar, text-fit (both sizes), mutation with the list written first, a "press these keys" list. A new tile or shelf CSS: run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker).
   - **68f's rule applies:** no team, league or broadcaster names in the app, the tests or the store copy; the mock's titles only ("Clock and Tone", "نشرة الاختبار المسائية").
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `797807a..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep `✘`) and the trace (`gh run download <run> --name playwright-report-N`). For a known flake (memory iptv-ci-media-ffmpeg-apt): public again, then `gh run rerun <run> --failed`. For a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick 68e2 and 68e, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).
5. **After 68e:** 68f (small: a test that scans the catalogs for team/league/broadcaster names; "low-memory TVs scan fewer days" is the guide's own window by tier, `EPG_WINDOWS`; mutation covering the scan and the reminder clock), then 68g `[needs TV]`, then step 69.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `93ececb` (RELAY tick 68e1, leg 201's row), on `797807a` (PR #237's merge), on `44977c3` (68e1), on `9836ef4` (leg 200's handover).
  - The remote branch is at `44977c3`; `origin/main` is at `797807a`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 201 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 201's build of 68e1 (the LG still has leg 200's 68d1 build installed);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate68e1.py`, `mutate68e1-list.md`, `mutate68e1-unit.log`, `mutate68e1-e2e.log`; leg 201's logs `typecheck68e1.log`, `lint68e1.log`, `test68e1.log`, `build68e1.log`, `e2e68e1-follows.log`, `e2e68e1-follows-control.log`, `e2e68e1-textfit.log`;
    - leg 200's `mutate68d2*`, the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/` with mute.js, heap.mjs…);
    - screenshots: `artifacts/screenshots/follows-remind-on-{en,ar}.png`, `text-fit/*-settings-follows-remind-on.png`, leg 200's `lg200-*.png`;
    - the earlier runners (`mutate63a.py` is the base), `size68d1.mjs`, older files (`67b-ui.patch`, `67b2-draft/`: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Leg 201 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 201):**
  - on CI: PR #237's first run green (9/9: engines 9m37s, media 16m39s, e2e 11m10s and 14m31s, throttled 2m14s, unit 2m15s, web 3m17s), merged;
  - locally: lint, typecheck (root and packages); `pnpm test` 10,629 passed (397 files); e2e `follows.spec.ts` (6: 68d1's two, 68d2's two, 68e1's en/ar) and a control run after mutation, `text-fit.spec.ts` (4); mutation 63/63 unit + 3/3 e2e; `build:tv` (sizes above); screenshots of the switch on in en/ar and at Larger text looked right.
- **Not verified:**
  - **Main's `onGuides`/`onCatalog` runs** of "Remind me of all": no e2e makes a refresh swap a guide in (the runner is unit-tested; the e2e drives the same `run` through the hook, the switch and the start).
  - **68d2 and 68e1 on a TV** (desktop e2e only).
  - **The Samsung halves** of 66g, 67e, 68g (AVPlay: pause/rewind/start over, the box, an alert over it; the scan's time at scale, PLAN-2 §6.7's risk).
  - **An HLS archive on the LG** (RIGHT inside it), an archive's end (`ended`) on either TV.
  - **Black flashes by eye** on either TV; **whether a TV keeps timers while Lablo is hidden**; **whether the TV's own screensaver comes** once a rested preview stops.
  - **Real providers:** HLS sessions against `max_connections` after their last segment; archive lag and refusals; paused live connections.
  - **Pointer users (LG Magic Remote):** pointer moves and the wheel don't count as keys for "Still watching?" or a preview's rest; a click is untested on a TV.
  - **Against the real services (step 34):** R2, Upstash, R2's CORS, a phone's upload.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **My teams' text page rows:** row 0 the switch, row 1 "Stop following", matches from row 2 (testids `follow-row-0`, `follow-row-1`, `follow-row-2…`). With no match the focus starts on row 0.
- **A text-fit look that turns "Remind me of all" on must use a text with no matches** ('zzzz'): a real text stores reminders whose alerts pop over later screens at a clock jump.
- **A new `__LABLO_TEST__` member goes in three places:** `apps/tv/src/test-hook.ts`, `apps/tv/src/env.d.ts`, and `e2e/lablo-test.d.ts` (the root `tsc -p tsconfig.json` catches a missing one).
- **A reminder removed ahead of its alert minute leaves a `reminderSkips` entry:** a test expecting an empty profile after a remove must remove at or after the alert minute.
- **A malformed-entry case in a reader test must pass every other filter,** or the guard's mutant survives (a skip with start 1.5 was dropped as past anyway).
- **`async` costs nothing extra in main.js** (the helper is already in): a `.then` rewrite saved 0 KB and its extra microtask broke tests that expect the first call synchronously.
- **Python patch scripts through a Bash heredoc fail on quotes** ("unexpected EOF"): write them with the Write tool (as this leg did for every batch).
- **The context:** a full step (data + main + page + e2e + mutation + CI) filled this leg; 68e2 is one leg's work on its own.

**Leg 200, still true:**
- **Run vitest from the repo root** (`pnpm exec vitest run apps/tv/src/...`): inside `apps/tv` it skips `test/vitest-setup.ts`, so Arabic assertions fail falsely.
- **settings.js can import main-side modules** (`guide/programme-details.ts`, `ProgrammeDialog.tsx`, `player/catchup.ts`) at no settings.js cost.
- **A dialog over a settings page with a VirtualList:** draw the list on the page's own `Screen` (from `nav.push`), never `binding.nav.top`.
- **The guide's details id `programme` collides in LiveApp** (it paints the guide for it): reuse the details over another screen with `createDetails({ id })` and list that id in its screens.
- **`toHaveBeenCalledWith(x)` fails for a call `(x, undefined)`.**
- **e2e for a programme on air on 101:** `steadyOnAir()` in `e2e/follows.spec.ts` (3+ minutes left; its `next` starts 3+ minutes ahead); titles from the mock's `programmes(guideOf(ordered[0]), ms, ms+1)`; follows written with `restartWith(page, { follows: [...] }, '/?locale=…')`; 101 and 112 both carry 101's guide (a title matches on both).
- **The LG (memory iptv-lg-tv-devmode):** `pnpm tv keys --webos` lacks RW/FF (use `artifacts/lg-drive.ts keys RW`); with the player bar hidden the first key only shows it; Go live / Start over are `player/actions/6`; put Fit and English back after checks; mock and inspector processes outlive TaskStop (end by port 8080/9998).
- **The RELAY CONTEXT CHECK fires at about 450k.**

**Leg 199, still true:**
- **A new Settings page touches many places** (settings-state.ts): the `SettingsItem` type and `SETTINGS_ITEMS`, `SETTINGS_SCREENS`'s concat, the option, the `Settings` field, the create, the items filter, the open branch, dispose, **and the returned object**; SettingsScreen.tsx's `itemText`, `data-pending`, `data-editing` and the render line. Pins: `guides-state.test.ts`, `parental-view.test.ts`, the two fakes (`channel-edit-screen.test.ts`, `unmatched-screen.test.ts`), and `unmatched-screen.test.ts`'s pending sum. A `FollowsHost` change also touches `guides-state.test.ts`'s host fake.
- **An i18n line with `{channel}` isolates the name with bidi marks:** check that the line contains it.
- **A JSX view costs:** measure a module with `artifacts/size68d1.mjs`.
- **Settings has 15 rows** ("My teams" row 5, "Reminders" row 4). `openSettings` + `toSettingsRow(remote, 'follows')`, `fromSettingsRow(remote, 'follows', 'reminders')` address them by id.

**Leg 198, still true:**
- **A guide deleted and stored again restarts at generation 1:** anything cached across calls keys on the generation **and** `EpgMeta.updatedAt`.
- **`searchTerms` sorts by length only:** a cache key on a text's words needs its own `.sort()`.
- **`normalize.ts` has its own `Uint16Array`:** keep normalizing in workers.
- **The mock's `lablo.test1` feeds two live channels** (101 and 112). The adult channel 109 has no guide.
- **e2e against the store at "now":** read the page's clock before and after the calls and accept either minute.

**Leg 197 and older, still true:**
- **An empty list zone's focus path is `<screen>/<zone>/-1`.** OK on an empty zone never reaches `onSelect`.
- **The Arabic catalog test needs an Arabic letter in every Arabic string.**
- **Settings' intro line (`guides__intro`) is one line:** with Larger text, about 97 English characters fit.
- **Never import `keySource` (or anything from core's `search.ts`) into main:** +5 KB of typed-array polyfills.
- **The wide dialog's buttons wrap** (about 1,104 px for the row): short labels for a toggle that changes width.
- **`page.clock.install()` before onboarding survives `page.reload()`**; mid-test it works when a `page.goto` follows.
- **A redundant guard can't die in mutation:** check before the run whether another covers it, and remove it.
- **A new optional profile field touches:** its module; `profile.ts` (type, `ProfileEdit` kind, delete-when-empty); `source-removal.ts` (when the data is a source's); `index.ts` and `client.ts`; `check-backup`'s `KEPT_MARKERS` (and its test's "lacks" line).
- **`pnpm e2e:web --project=tv e2e/backup-api.spec.ts --workers=1`** with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef` runs locally in about 25 s.
- **`DetailsTarget`'s times are the grid's** (UTC minutes after the tvg-shift): a `ProgrammeMatch`'s are too.
- **A clock jump of 4+ hours with no key ends the live list's preview** (67d2).
- **A one-connection provider in an e2e:** `mock({ fixture: { ...f, accounts: f.accounts.map(...maxConnections: 1) }, media: new PlaceholderMedia({ liveIntervalMs: 20 }) })` with `f = loadServerFixture()`.
- **`openSettings` (e2e/settings-rows.ts) presses UP once and expects the header:** call it from the list's row 0.
- **Settings › Player has 10 rows:** "Still watching?" row 5, the sleep timer row 6, "Preview while browsing" row 8, "Accessibility" row 9.
- **A fast e2e kill can be real:** always do the control run. Never run mutation while a local e2e runs; wait for the runner's `DONE` line.
- **A preview starts 600 ms after any rest on the live list, in every e2e.** A spec that changes the provider under it: move the focus to the rail first.
- **With the default e2e mock, the synthetic live stream opens for about 44 s** before it fails. To fail fast, 404 a stream with a scenario.
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **A test that names a constant the code doesn't export yet can hang vitest for good:** add stubs first. A hung vitest: `taskkill /PID <its pnpm pid> /T /F`.
- **The player's shared `seq`:** anything that bumps it while the player is open drops the player's own pending row load or seek.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **The mock's archives stop at now** (66a): for a programme on air use `mock({ now: () => NOW + 10 * MINUTE })` or the real clock.
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` change runs all 9.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e or a mutation run is going.
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`** (the alert host has its own root: use `e2e/alerts.ts`).
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), core's `search.ts` and `normalize.ts` (typed arrays), `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; CSS `min()`/`max()`.
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `async`/`await`, `Object.values`/`entries`/`keys`, `padStart`, `.sort(`, `.filter(`, `.some(`, `indexOf`, optional chaining, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, CSS `calc()`, `Number.isSafeInteger`.
  - Write ES2019, with UI text from the catalogs.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs (test files are safe).
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone first.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`; typing on the own keyboard: `artifacts/lg-drive.ts type <text>` then `tap Done`. Mute Lablo after every launch (`artifacts/21L-tools/mute.js`).
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid (ports 9998, 8080).

**Build and CSS:**
- **After a change to VirtualList, ListRow, row or tile CSS, or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker).
- **Budgets now:**
  - Tizen main.js 455.3 of 500 KB (webOS 441.6);
  - settings.js 172.8 of 200;
  - ar.js 56.8 of 200;
  - workers: query 114.0, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its own loader, loading screen and budget line. e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–17 min (media is last). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`; write patch scripts with the Write tool. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`. No `prettier` binary in the repo (lint is eslint). This shell's `date` prints "EST" but shows local wall time.
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value.
- **No team, league or broadcaster names** in the app, the tests or the store copy (68f's rule, PLAN-2 §6.7).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e and 68g are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Leg 201's calls (reversible, none blocking):**
  - "Remind me of all" is a row on a text's page (row 0, before "Stop following");
  - off stops the adds; the reminders it added stay (taking them out would need each reminder to name its text);
  - a reminder taken out ahead of its alert is never auto-added again (until the user adds it); skips kept in the order taken out, 100 at most;
  - matches on air or within their alert minute are never auto-added;
  - the runs: after a refresh swapped a guide or a catalog in, when a switch turns on, once after the start; no run while nothing has the switch on;
  - no "full" line when the cap stops the adds; no per-text count on the row;
  - 68e split into 68e1 and 68e2.
- **Leg 200's calls:** the details over My teams reuse the guide's dialog under their own id; no "Guide channel" there; a match on air: "Watch live" first, "Start over" only with the archive; a match ended meanwhile gets the past buttons; Start over on a hidden group's channel plays live; a channel gone or locked at OK: nothing plays.
- **Leg 199's calls:** "My teams" is a Settings row after "Reminders", in settings.js ("My teams" / "فرقي"); texts in the order added, equal ignoring case, 40 code units; "Stop following" asks nothing; a text's page doesn't tick while open.
- **Leg 198's calls:** the scan reads titles only; a word matches anywhere in the title; 500 kept per text; hidden channels stay, locked never.
- **Leg 197's calls:** the Reminders page in Settings, in settings.js; a reminder whose channel the worker doesn't give is left out; "Remove reminder" focused; no "Remove all".
- **Leg 196's calls:** "Remind me" / "Reminder set"; a reminder whose channel is gone or locked at alert time gives no alert and goes; Watch closes the player first unless it plays that channel live.
- **Leg 195's calls:** a reminder keeps `end`; the channel by its key; the 100 cap refuses.
- **Legs 190–194's calls:** the preview's rest count in the player's guard; the sleep timer's end also ends a preview; "Preview while browsing" on by default; OK takes over only a still-on stream; BACK alone keeps the stream; adult never previews; names cut before badges; 640×360 at the list's inline end; 600 ms of rest.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **settings.js headroom:** about 27 KB left; a later Settings-heavy step may need a lazy file of its own.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (and 68f's wording limits).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s), **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`): constants; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers.

## Checks for Omar
1. **Press these keys for 68e1** (`pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it):
   - Settings (UP to the header, RIGHT to the gear, OK), DOWN five times to "My teams", OK; "Add a team or show", type "clock", "Follow"; OK on "clock".
   - The text's page: row 0 "Remind me of all" with "Off" beside it and "Sets a reminder for each programme here, and for new ones" under it; row 1 "Stop following"; the matches below, the first focused.
   - UP twice to "Remind me of all", OK: "On", and the line "Lablo adds the new ones each time it reads the guides".
   - Back to Settings, UP to "Reminders", OK: a reminder for each "clock" programme starting more than a minute from now (up to 100).
   - OK on one, "Remove reminder". Restart the app (reload): the removed one doesn't come back; the others stay.
   - Back in My teams › "clock", OK on "Remind me of all": "Off" (the reminders stay).
   - `?locale=ar-SA`: the same, mirrored ("ذكّرني بها كلها", "مفعّل" / "متوقف").
   - Settings › Player › Accessibility › Larger text: the row fits.
2. **Press these keys for 68d2:** My teams › "clock": OK on a match to come ("Remind me" focused, "Watch the channel", "Close"; no "Guide channel"); on a match on air ("Watch live" focused, "Start over" on "Lablo Test 1 SMPTE", "Close"); Back returns to the page.
3. **68d1:** Settings › My teams: add "clock" (its row "N coming up · next: …"), its page by day ("Today", "Tomorrow"), "Stop following"; "CLOCK" again adds no second row; Arabic "نشرة".
4. **68c (no screen):** in `pnpm dev` after onboarding, the console: `__LABLO_TEST__.guideMatches('clock').then(console.log)`; `__LABLO_TEST__.scanGuides('clock')` twice shows `cached: 1` on the second; `__LABLO_TEST__.remindFollows()` resolves `true`.
5. **68b2 / 68b1:** two reminders set in the guide, then Settings › "Reminders": two rows in time order; OK, "Cancel" keeps one; OK, OK removes it. A programme starting within a few minutes: "Remind me"; a minute before, the card "Starting in 1 minute" with "Watch" and "Dismiss".
6. **67d2, 67d1, 67c2, 67c1, 67b2, 66f–66c:** as in RELAY's rows 184–194 (sleep timer; hold DOWN; "Preview while browsing" off; OK/Back keeps the stream; `r` / Space / "Start over").
7. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
8. **On the real TVs:** the Samsung halves of 66g, 67e and 68g; 68d2 and 68e1 on a TV; an HLS archive on the LG. A leg does these when a TV answers by itself.
9. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons. **Audio Guidance** on an LG that offers it (step 86).
10. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: the lists in RELAY's rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1 and **68e1** ("ذكّرني بها كلها", "مفعّل" / "متوقف", "يضبط تذكيرًا لكل برنامج هنا وللبرامج الجديدة", "يضيف لابلو البرامج الجديدة كلما قرأ الأدلة"; "فرقي" may want another title).
11. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec;
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names are `DATABASE_URL`, `R2_ACCOUNT_ID` (read at build too), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 token, Object Read & Write on the pairing bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `LABLO_RATE_SECRET` (32+ characters). Also a second, public R2 bucket on a custom domain for the speed file and the test stream. He puts the values in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them).
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app. Lablo was left running there (muted).
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry (step 86's list already does). The speed test downloads up to 25 MB per check: worth a line in the help text.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-one CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
