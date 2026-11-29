# Lablo IPTV: relay leg 200 opening prompt (written by leg 199, 2026-11-29)

You are leg 200 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–198** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a, 68b1, 68b2 and 68c. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 400 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 199 (this one) refined 68d, split it, and built 68d1** (PLAN-2 §6.7). **68d1 is ticked; 68d stays open until 68d2.**
  - **Refined** (RELAY's block "Refined in leg 199" under 68d): 68d1 = the texts and the pages; 68d2 = OK on a match opens the details with Watch live / Start over / Remind me, plus the live path that starts a found channel over from its archive. The page is Settings › "My teams", a row after "Reminders", in settings.js.
  - **Built** (block "Built in leg 199" under 68d1; architecture.md "Built in step 68d1"):
    - data `packages/data/src/follows.ts`: the profile's optional `follows` (`Follow` `{ text }`), `MAX_FOLLOWS` 10 (= `SCAN_TEXTS_MAX`, a test pins them), `FOLLOW_TEXT_MAX` 40, `followText` (trim, one space between words, cut without half a pair), `sameFollow` (ignoring case), `followsOf`, `applyFollowChange`; edit `{ kind: 'follow', change: { op: 'add' | 'remove', text } }`. No source's (a source's removal keeps them). Kept in the backup (`check-backup`'s marker `"text":"Follow kept"`; `e2e/backup-api.spec.ts`'s two texts).
    - the page `apps/tv/src/settings/follows-page.ts` + `FollowsPage.tsx`, screens `follows` / `follow-add` / `follow` (`FOLLOW_SCREENS`), one zone `rows` each (the add dialog: `field` + `actions`):
      - `follows`: row 0 "Add a team or show" (OK does nothing at 10), then a row per text with "{n} coming up · next: {day} {time}" / "one is on now" / none / "Over {n}…" / a failed scan. One `guideMatches` for every text at each opening, and again after an add;
      - `follow-add`: the channel editor's form (`createTextEditor`, `TextField`, DOM id `follow-text-input`);
      - `follow`: row 0 "Stop following" (no question), then the matches (`FollowRow`: `match`, `channel` name, `days` from the scan's local day, `first` of its day). Names by `itemsByKey` (`KEY_BATCH` a call; gone or locked left out). **OK on a match does nothing yet** (`openText`'s `onSelect` only handles `FOLLOW_STOP_ROW`).
    - Settings: option `follows: { engine }` (main passes `dataEngine()`), the row id `follows` (Settings now has **15 rows**; "My teams" is row 5), the screen's `data-pending` and `data-editing` include the page; CSS `follows__match`, `follows__day` (320 px, accent, body size), `follows__body`.
  - **PR #235, merged as `4c41304`** (green on the first run, 9/9). Mutation 49/49 unit; e2e 3/4, the fourth (the `data-pending` sum) killed by a unit test in `unmatched-screen.test.ts`.
  - **Sizes:** settings.js 159.1 → **171.4 KB of 200** (the page 5.0 + its view 7.1 KB minified); main.js Tizen 450.2 → 451.8, webOS 436.4 → 438.0; ar.js 54.1 → 56.4; query.worker 111.6 → 112.6; other workers unchanged.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **No TV answered** (the LG timed out; the PC is on 192.168.1.x, not the Samsung's hotspot): **66g and 67e stay open** (`[needs TV]`).
- **Next: step 68d2, OK on a match** (phase 14, PLAN-2 §6.7): the guide's details dialog over "My teams" with Watch live / Start over / Remind me. **Done when:** standard done.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 68** in full: "Refined in leg 195", 68b1's "Checked in leg 196" (Watch's `located` + `playFound`), **68d's "Refined in leg 199", 68d1's "Built in leg 199", 68d2**, then 68e–68g;
   - 67e (`[needs TV]`), 66g (`[needs TV]`);
   - the last progress rows (legs 198 and 199).
2. **docs/PLAN-2.md §6.7.**
3. **docs/architecture.md:** "Built in step 68d1", "Built in step 68b1", "Built in step 68c".
4. **For 68d2** (grep; line numbers drift):
   - `apps/tv/src/guide/programme-details.ts`: `detailsActions(archive, remind)` always ends `'map', 'close'`; `DetailsTarget` (`key`, `channel: GuideChannel` = `{ number?, name }`, `start`/`end`/`title` in grid minutes, `archive`, `daysLeft`, `coming`); `DetailsReminders` (`has`, `toggle`); `createDetails` pushes screen id `DETAILS_SCREEN` = `'programme'`;
   - **the screen id collides:** `apps/tv/src/live/LiveApp.tsx` paints `GuideScreen` whenever `focus.screen === DETAILS_SCREEN` and a guide exists. Over "My teams" the dialog needs its own id (an id option in `createDetails`, or a new id) added to `FOLLOW_SCREENS`, and `FollowsPageScreen` paints `ProgrammeDialog` for it;
   - `apps/tv/src/guide/ProgrammeDialog.tsx` (`ACTION_TEXT`; words `details.watch` "Watch the channel", `details.archive`, `details.remind`/`details.reminded`; the guide's now menu uses `player.watchLive` / `player.startOver`);
   - `apps/tv/src/guide/now-menu.ts` (the guide's "Watch live" / "Start over" for the programme on air);
   - **the actions to build:** a match to come: "Remind me" (focused), "Watch the channel", "Close" (no "Guide channel": that's the guide's repair tool); a match on air: "Watch live", "Start over" when its channel's archive holds it (`canWatchFromStart(row, programme, nowMs)` in `apps/tv/src/player/catchup.ts`, which needs the `CatalogItem`: `follows-page.ts`'s `readNames` keeps only names now, keep the items), "Close";
   - **Watch:** main's path for a reminder's Watch (`apps/tv/src/reminders/reminder-watch.ts` `watchReminder`, the engine's `located({ key })`, `live.playFound`); settings.js gets it from main as a host function, like the `reminders` host;
   - **Start over:** `apps/tv/src/live/live-state.ts` `playFound` → `playIn` calls `options.play(row)`; a variant must call `player.catchup(row, programme)` instead (`player-state.ts` `catchup(index, programme)`). A hidden channel goes through `playOver` (no catch-up there): propose live then;
   - **Remind me:** main's reminder store `has` / `toggle` (main.tsx, the guide's `reminders` option);
   - the 68d1 e2e `e2e/follows.spec.ts` (real time, no `page.clock`; the hook's `guideMatches` for counts) and text-fit's "My teams" steps.
5. **Memory:** iptv-ui-test-gotchas (legs 196–199), iptv-text-fit-check, iptv-tv-bundle-polyfills, iptv-data-layer-test-gotchas, iptv-own-keyboard-gotchas, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, mutation-script-windows, iptv-tv-autonomous-muted, iptv-relay-overlap-ci, use-write-tool-for-doc-batches (leg 199: a lone surrogate truncated a file).

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `94fa15b` (RELAY tick 68d1, leg 199's row), `4c41304` (PR #235's merge), `97ff823` (68d1).
   - `origin/main` is `4c41304`; `origin/relay/iptv-20261101-214120` is `97ff823` (the docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g/67e, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If one answers: install today's main and mute Lablo after every launch. Run 66g's list, 67e's box checks, 67c1's OK/Back on AVPlay and webOS's `<video>` plane, 67c2's off switch, 67d2's rest, 68b1's alert over AVPlay and the LG's `<video>` (68g's second half), Settings › My teams on a TV (the own keyboard), and time a scan on the Samsung: `__LABLO_TEST__.scanGuides('news')` with a large guide (68g's first half).
   - Otherwise go on.
3. **Step 68d2.**
   - **Refine first against the code above, and write "Refined in leg 200" under 68d2:** the dialog's screen id, the actions per case (to come, on air with and without archive), the host functions main gives settings.js (watch, start over, reminders), where the items are kept, what the dialog shows while its read is out, what happens after Watch/Start over (the player over "My teams"; Back returns to the text's page), a hidden channel's Start over, en/ar words (reuse what exists).
   - Then tests first, e2e en/ar (a match to come: Remind me then "Reminder set", the profile's reminder; Watch plays the channel; an on-air match with catch-up: Start over plays the archive: the mock's catch-up channel, `mock({ now: () => NOW + 10 * MINUTE })` per memory iptv-mock-provider-gotchas), the text-fit check (the dialog's new cases, both sizes), mutation with the list written first, a "press these keys" list.
   - **68f's rule applies:** no team, league or broadcaster names in the app, the tests or the store copy; the mock's titles only ("Clock and Tone", "نشرة الاختبار المسائية").
   - Budgets: main.js Tizen 451.8 of 500; settings.js 171.4 of 200 (about 28 KB left: keep 68d2's settings.js part small; the details code is already in main).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `4c41304..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep `✘`) and the trace (`gh run download <run> --name playwright-report-N`). For a known flake (memory iptv-ci-media-ffmpeg-apt): public again, then `gh run rerun <run> --failed`. For a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick 68d2 **and 68d**, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).
5. **After 68d2:** 68e (Remind me of all: a switch per followed text, `Follow` gets an optional field, adds reminders for new matches after each guide refresh; a Home shelf "Coming up for you" that can open "My teams" through `settings.use`), maybe with 68f; then 68g `[needs TV]`.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `94fa15b` (RELAY tick 68d1, leg 199's row), on `4c41304` (PR #235's merge), on `97ff823` (68d1), on `0428ccf` (leg 198's handover).
  - The remote branch is at `97ff823`; `origin/main` is at `4c41304`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 199 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 199's build of 68d1;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate68d1.py`, `mutate68d1-list.md` (with the run's notes), `mutate68d1-unit*.log`, `mutate68d1-e2e.log`;
    - leg 199's logs: `test68d1.log`, `lint68d1.log`, `typecheck68d1.log`, `build68d1.log`, `engines68d1.log`, `e2e68d1-*.log`; `size68d1.mjs` (a module's minified size with everything else external: `node artifacts/size68d1.mjs`, edit its file list);
    - the earlier runners (`mutate63a.py` is the base), `poly-probe.py` (outdated), the 21L tools, `artifacts/probe61c/`, older files (`67b-ui.patch`, `67b2-draft/`: delete whenever);
    - screenshots: `artifacts/screenshots/follows-*.png`, `artifacts/screenshots/text-fit/*-settings-follows*.png`.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 199):**
  - on CI: PR #235's first run green (9/9: engines 10m41s, media 16m36s, e2e 8m51s and 14m20s, throttled 2m11s, unit 3m2s, web 3m26s), merged;
  - locally: lint, typecheck; `pnpm test` 10,560 passed (396 files); e2e `follows.spec.ts` (2), `text-fit.spec.ts` (4), reminders-page, settings-loading, parental-settings, tv-bundle (22 in all with follows); web e2e `backup-api.spec.ts` (2); mutation 49/49 unit + 3/4 e2e (the fourth killed by a unit test); `verify:engines --self-test --engine chrome68` all 41 runs as expected, 28 seeds caught; `build:tv` (sizes above); screenshots of both pages in en/ar at both sizes looked right.
- **Not verified:**
  - **"My teams" on a TV:** the own keyboard in the add dialog (desktop e2e types natively), the LG's pointer on the rows.
  - **The scan's time on the Samsung** (68g; PLAN-2 §6.7's risk). Desktop 1.1 s and CI 2.1 s for 668k programmes. "My teams" scans every followed text at each opening (one pass; the cache answers texts already scanned in the same guide generation).
  - **Reminders on the TVs:** an alert over AVPlay and over the LG's `<video>` plane; Watch from an alert on a TV (68g); the Reminders page on a TV.
  - **Whether a TV keeps timers while Lablo is hidden** (the reminder clock re-arms on visible).
  - **On the TVs:** 67b, 67c1, 67c2 and 67d2 on AVPlay and webOS's `<video>` plane (67e). Also everything since step 61, 66c–66f, and 66g's whole list.
  - **Whether the TV's own screensaver comes** once a rested preview stops.
  - **Real providers:** HLS sessions counted against `max_connections` after their last segment; archive lag and refusals; paused live connections.
  - **Pointer users (LG Magic Remote):** pointer moves and the wheel don't count as keys for "Still watching?" or a preview's rest; a click is untested on a TV.
  - **Against the real services (step 34):** R2, Upstash, R2's CORS, a phone's upload.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A new Settings page touches many places** (settings-state.ts): the `SettingsItem` type and `SETTINGS_ITEMS`, `SETTINGS_SCREENS`'s concat, the option, the `Settings` field, the create, the items filter, the open branch, dispose, **and the returned object** (forgetting it left `settings.follows` undefined); SettingsScreen.tsx's `itemText`, `data-pending`, `data-editing` and the render line. Pins: `guides-state.test.ts` (two `SETTINGS_ITEMS` pins, `SETTINGS_SCREENS`), `parental-view.test.ts` (the window's count and its last `top`), the two fakes (`channel-edit-screen.test.ts`, `unmatched-screen.test.ts`: `<page>: null`), and `unmatched-screen.test.ts`'s pending sum (the only test that kills a missing `data-pending` term: e2e can't time it).
- **An i18n line with `{channel}` isolates the name with bidi marks:** an e2e that expects the line to start with the name fails; check that it contains it.
- **A Python patch through a Bash heredoc turns `\\ud83d` into a real surrogate:** the write fails after `open(p, "w")`, leaving the file **empty**. Write TS tests with surrogates through the Write tool using `String.fromCharCode(0xd83d)`.
- **A JSX view costs:** FollowsPage.tsx is 7.1 KB minified (many `data-testid` props). Measure a module with `artifacts/size68d1.mjs` (pnpm's esbuild at `node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/lib/main.js`).
- **A row with a day column:** `.groups__row` is a column flex with `justify-content: center`; a row-direction variant needs `justify-content: flex-start` too.
- **Settings has 15 rows** ("My teams" row 5, "Reminders" row 4). `openSettings` + `toSettingsRow(remote, 'follows')` address it by id.
- **The RELAY CONTEXT CHECK fired at about 450k while CI ran:** a page step with data, two pages, e2e, text-fit, mutation and engines fills a leg.

**Leg 198, still true:**
- **A guide deleted and stored again restarts at generation 1:** anything cached across calls keys on the generation **and** `EpgMeta.updatedAt`.
- **`searchTerms` sorts by length only:** a cache key on a text's words needs its own `.sort()`.
- **`normalize.ts` has its own `Uint16Array`:** keep normalizing in workers; a page that needs a text's words asks a worker.
- **The bench's calibrated budget (30)** catches a 3× slowdown on the desktop but not on CI.
- **The mock's `lablo.test1` feeds two live channels** (101 and 112). The adult channel 109 has no guide.
- **e2e against the store at "now":** read the page's clock before and after the calls and accept either minute.

**Leg 197, still true:**
- **An empty list zone's focus path is `<screen>/<zone>/-1`.** OK on an empty zone never reaches `onSelect`.
- **The Arabic catalog test needs an Arabic letter in every Arabic string.**
- **Settings' intro line (`guides__intro`) is one line:** with Larger text, about 97 English characters fit.
- **`signal.subscribe(fn)` runs `fn` untracked** (signals-core 1.14.5).

**Leg 196, still true:**
- **Never import `keySource` (or anything from core's `search.ts`) into main:** +5 KB of typed-array polyfills.
- **The wide dialog's buttons wrap** (about 1,104 px for the row): pick short labels for a toggle that changes width.
- **`page.clock.install()` before onboarding survives `page.reload()`.**
- **A redundant guard can't die in mutation:** check before the run whether another covers it, and remove it.

**Leg 195, still true:**
- **A new optional profile field touches:** its module; `profile.ts` (type, `ProfileEdit` kind, delete-when-empty); `source-removal.ts` (when the data is a source's); `index.ts` and `client.ts`; `check-backup`'s `KEPT_MARKERS` (and its test's "lacks" line).
- **`pnpm e2e:web --project=tv e2e/backup-api.spec.ts --workers=1`** with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef` runs locally in about 25 s.
- **`DetailsTarget`'s times are the grid's** (UTC minutes after the tvg-shift): a `ProgrammeMatch`'s are too.

**Leg 194 and older, still true:**
- **A clock jump of 4+ hours with no key ends the live list's preview** (67d2). Grep `e2e/` for long jumps before CI.
- **`page.clock.install()` works mid-test** when a `page.goto` follows: keep such a step last.
- **A one-connection provider in an e2e:** `mock({ fixture: { ...f, accounts: f.accounts.map(...maxConnections: 1) }, media: new PlaceholderMedia({ liveIntervalMs: 20 }) })` with `f = loadServerFixture()`.
- **The list's first preview can start before `settled(root)`:** take a request log's count at the test's start.
- **`openSettings` (e2e/settings-rows.ts) presses UP once and expects the header:** call it from the list's row 0.
- **Settings › Player has 10 rows:** "Still watching?" row 5, the sleep timer row 6, "Preview while browsing" row 8, "Accessibility" row 9.
- **A fast e2e kill can be real:** always do the control run. Never run mutation while a local e2e runs.
- **Ask an app callback that reads "what is on top" only after the screen pops.**
- **A Preact component that reads plain data repaints only when one of its signals changes.**
- **A preview starts 600 ms after any rest on the live list, in every e2e.** A spec that changes the provider under it: move the focus to the rail first.
- **With the default e2e mock, the synthetic live stream opens for about 44 s** before it fails. To fail fast, 404 a stream with a scenario.
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **Mutation via e2e:** never run another e2e, `pnpm test`, lint or typecheck while it runs; wait for its `DONE` line.
- **A test that names a constant the code doesn't export yet can hang vitest for good:** add stubs first. A hung vitest: `taskkill /PID <its pnpm pid> /T /F`.
- **The player's shared `seq`:** anything that bumps it while the player is open drops the player's own pending row load or seek.
- **The controller's first play logs `stop` before `load`.** `await player.stop()` under `FakeClock` never settles.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists** (and always for `programme` while a guide exists: 68d2's collision).
- **The mock's archives stop at now** (66a): for a programme on air use `mock({ now: () => NOW + 10 * MINUTE })`.
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` change runs all 9.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Mutation:** a test that computes with a constant can't kill a changed constant; never wrap a mutation script in an outer `timeout`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e or a mutation run is going.
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`** (the alert host has its own root: use `e2e/alerts.ts`).
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), core's `search.ts` and `normalize.ts` (typed arrays), `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; CSS `min()`/`max()`.
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`/`keys`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, CSS `calc()`, `Number.isSafeInteger`.
  - Write ES2019, with UI text from the catalogs.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs (test files are safe).
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone first.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow, row CSS or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker).
- **Budgets now:**
  - Tizen main.js 451.8 of 500 KB (webOS 438.0);
  - settings.js 171.4 of 200;
  - ar.js 56.4 of 200;
  - workers: query 112.6, pair 107.0, backup 103.7, config 102.3, ingest 101.8, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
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
- **Python:** `newline=""` and `python -X utf8`; write patch scripts with the Write tool (a heredoc mangles backslashes and escapes). No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value.
- **No team, league or broadcaster names** in the app, the tests or the store copy (68f's rule, PLAN-2 §6.7).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g and 67e are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Leg 199's calls (reversible, none blocking):**
  - "My teams" is a Settings row after "Reminders", in settings.js ("My teams" / "فرقي"); 68e's Home shelf can open it;
  - 68d split into 68d1 and 68d2;
  - texts in the order added, equal ignoring case, 40 code units; a text of punctuation only is kept and finds nothing (telling needs core's search.ts, workers only);
  - "Stop following" asks nothing; after it the focus is on the row that takes its place;
  - a text's page uses the texts' page's scan and doesn't tick while open.
- **Leg 198's calls:** the scan reads titles only; a word matches anywhere in the title; 500 kept per text; hidden channels stay, locked never; programmes ended up to 36 h back in guide time are scanned, then dropped per channel.
- **Leg 197's calls:** the Reminders page in Settings, in settings.js; a reminder whose channel the worker doesn't give is left out; "Remove reminder" focused; no "Remove all", no Watch from the page.
- **Leg 196's calls:** "Remind me" / "Reminder set"; a reminder whose channel is gone or locked at alert time gives no alert and goes; Watch closes the player first unless it plays that channel live; `closed` keeps the reminder.
- **Leg 195's calls:** a reminder keeps `end`; the channel by its key; the 100 cap refuses; an edit that changes nothing writes nothing; 68f may join 68e's leg.
- **Legs 190–194's calls:** the preview's rest count in the player's guard; the sleep timer's end also ends a preview; "Preview while browsing" on by default; OK takes over only a still-on stream; BACK alone keeps the stream; adult never previews; names cut before badges; 640×360 at the list's inline end; 600 ms of rest.
- **66f–66c's calls (reversible):** as in RELAY's rows 184–187.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **settings.js headroom:** 28.6 KB left; a later Settings-heavy step may need a lazy file of its own.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (and 68f's wording limits).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none.
- **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`): constants; Omar can change them.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers.

## Checks for Omar
1. **Press these keys for 68d1** (`pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it):
   - On the live list: UP to the header, RIGHT to the gear (Settings), OK. DOWN five times to "My teams" (under "Reminders"), OK.
   - The page: "My teams", the line "Add a team, a show or any words: Lablo lists the programmes to come that hold them.", and one row "Add a team or show" ("You can follow up to 10").
   - OK: the dialog "Add a team or show". DOWN to "Follow", OK: "Type a word or a name." under the box.
   - UP, OK, type "clock", OK (Enter), OK on "Follow": the dialog closes on a row "clock": "Looking in the guides…", then "N coming up · next: Today 8:00 PM" (or "one is on now").
   - OK on "clock": its page, "N programmes coming up", "Stop following" on top, then the "Clock and Tone" programmes with their channels; the day ("Today", "Tomorrow", then dates) only on the first row of each day. DOWN through them (OK on one does nothing until 68d2).
   - UP to "Stop following", OK: back on the empty page.
   - Add "clock" again, then "Add" and type "CLOCK": the dialog closes on the same row, no second one.
   - `?locale=ar-SA`: the same, mirrored ("فرقي"; type "نشرة": the evening bulletins).
   - Settings › Player › Accessibility › Larger text: taller rows, nothing cut.
2. **68c (no screen):** in `pnpm dev` after onboarding with the mock's guide, the console: `__LABLO_TEST__.guideMatches('clock').then(console.log)`; `__LABLO_TEST__.scanGuides('clock')` twice shows `cached: 1` on the second.
3. **Press these keys for 68b2:** set two reminders in the guide (UP to the header, OK on "Guide"; RIGHT to the next programme, OK, OK, Back; again), then Settings › "Reminders" (DOWN four times): two rows in time order; OK, "Cancel" keeps one; OK, OK removes it; `?locale=ar-SA` mirrored; Larger text: nothing cut.
4. **Press these keys for 68b1:** in the guide, OK on a programme starting within a few minutes: "Remind me" first and focused; OK toggles "Reminder set"; a minute before it starts the card "Starting in 1 minute" with "Watch" and "Dismiss"; reload after it started: "On now".
5. **Press these keys for 67d2:** Settings › Player › "Sleep timer" (seventh row) at 30 minutes; rest on a channel; after 30 minutes the box empties with "The sleep timer has ended…"; any button brings it back.
6. **Press these keys for 67d1:** hold DOWN on the live list (nothing plays while the focus moves); CH− a dozen times quickly; OK then Back (the same channel in the box); LEFT to the rail (RIGHT in Arabic): the box empties.
7. **Press these keys for 67c2:** Settings › Player › "Preview while browsing" (the ninth row) Off: the list fills the width; On again: the box beside the list.
8. **Press these keys for 67c1** (`pnpm mock:media` once): rest on "Lablo Test 1 SMPTE": bars in the box; OK: full screen; Back: the bars still moving in the box.
9. **Press these keys for 67b2:** rest on "Lablo Test 1 SMPTE"; DOWN quickly through a few rows; Larger text (long names end in "…").
10. **Press these keys for 66f** (`pnpm mock --scenario catchup-lag`): on "Lablo Test 1 SMPTE" live, in the first half of a minute, press `i`, then LEFT. More in RELAY's row 187.
11. **Press these keys for 66e, 66d and 66c:** `r` shows "5 min behind live" and "Go live"; Space pauses with "1 min behind live"; "Start over" at the end of the programme's line. More in RELAY's rows 184–186.
12. **66a:** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today>:<last hour UTC>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now.
13. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
14. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
15. **The connection speed (64b):** Settings › Check the connection with the config stand-in shows "Fast enough for 4K".
16. **The funnel (63a/63b):** `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen; `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
17. **On the real TVs (66g, 67e, 68g and what's open since 61):** install today's main on the LG and the Samsung. The preview box and OK/Back; "Preview while browsing" off; the screensaver after a rested preview; a reminder's alert over the playing picture and its Watch; Settings › Reminders; Settings › My teams with the TV's own keyboard; a guide scan's time (`__LABLO_TEST__.scanGuides('news')`); PLAY/PAUSE, RW, "Go live", a 10+ minute pause; Arabic. A leg does this when a TV answers by itself.
18. **Press these keys for 61d:** `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
19. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
20. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
21. **Audio Guidance** on an LG that offers it (part of step 86).
22. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read:
    - 64b's speed words;
    - 66c: "ابدأ من البداية"; 66d: "متأخر عن البث المباشر بـ… دقيقة", "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر"; 66e: "انتقل إلى البث المباشر"; 66f: "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر";
    - 67b2: "تعذّر تشغيل هذه القناة هنا. اضغط «موافق» لفتحها."; 67c2: "المعاينة أثناء التصفح", "تشغّل القناة المحددة في مربع بجانب القائمة"; 67d2: "لم يُضغط أي زر منذ مدة. اضغط أي زر لتشغيلها مجددًا.", "انتهى مؤقّت النوم. اضغط أي زر لتشغيلها مجددًا.";
    - 68b1: "ذكّرني", "تم ضبط التذكير", "لديك 100 تذكير. احذف واحدًا منها لإضافة آخر.", "يبدأ بعد دقيقة", "يُعرض الآن", "{title} على {channel}، {times}.", "برنامج على {channel}، {times}.";
    - 68b2: "التذكيرات", "البرامج التي يذكّرك بها لابلو قبل بدئها بدقيقة", "يذكّرك لابلو قبل بدء كل برنامج بدقيقة ما دام مفتوحًا. اضغط «موافق» على أحدها لحذفه.", "ليس لديك أي تذكير. افتح في الدليل برنامجًا قادمًا واختر «ذكّرني».", "تعذّرت قراءة تذكيراتك.", "بلا عنوان", "{channel} · {day} · من {start} إلى {end}", "حذف التذكير";
    - **68d1:** "فرقي", "البرامج القادمة التي تحمل عناوينها كلماتك", "يبحث لابلو في أدلة البرامج عن البرامج التي تحمل عناوينها كلماتك.", "أضف فريقًا أو برنامجًا أو أي كلمات، وسيعرض لابلو البرامج القادمة التي تحملها.", "إضافة فريق أو برنامج", "يمكنك متابعة ما يصل إلى {n}", "تتابع {n}. أوقف متابعة أحدها لإضافة آخر.", "جارٍ البحث في الأدلة…", the counts ("برنامج واحد قادم", "# برامج قادمة"…), "التالي: {day} {time}", "أحدها يُعرض الآن", "لا شيء قادم في الأدلة", "أكثر من {n} برنامج قادم: أضف كلمة", "تعذّر البحث في الأدلة", "يعرض لابلو البرامج القادمة التي تحمل عناوينها كل الكلمات.", "الكلمات", "اسم فريق أو برنامج", "متابعة", "اكتب كلمة أو اسمًا.", "تعذّر الحفظ. حاول مرة أخرى.", "لا شيء قادم في الأدلة لهذه الكلمات.", "أكثر من {n} برنامج قادم. أضف كلمة لتضييق البحث.", "إيقاف المتابعة", "يتوقف لابلو عن البحث عن هذه الكلمات", "اليوم", "غدًا", "{channel} · من {start} إلى {end}". ("فرقي" also reads as "my teams" only with context: a native may prefer another title.)
23. **Release:** `pnpm release:check --no-build`.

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
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
