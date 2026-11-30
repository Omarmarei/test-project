# Lablo IPTV: relay leg 214 opening prompt (written by leg 213, 2026-11-30)

You are leg 214 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–212** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69e (69e2b last). Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 520 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 213 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g skipped.
  - **69f refined and split** (RELAY 69f's "Refined in leg 213"): **69f1** the Iftar and Suhoor countdowns, **69f2** the Hijri date beside the clock and its adjust row.
  - **69f1 built and merged** (RELAY 69f1's "Built in leg 213"; architecture.md "Built in step 69f1"):
    - `apps/tv/src/prayer/ramadan.ts`: `ramadanCountdown(doc, now)` → `{ kind: 'iftar' | 'suhoor', due }` or null (with a city chosen; on a fast day Suhoor ends at that day's Fajr, then Iftar at its Maghrib; from Maghrib, when the next day fasts, Suhoor ends at the next Fajr; none on Eid's eve; the viewer's minutes; rounded to the minute as the rows show them; polar days none); `countdownText` ("Iftar in 2 h 14 min", «الإفطار بعد 2 س 14 د», «الإمساك بعد 45 د»; the movie details' `movie.hours`/`movie.minutes`; minutes rounded up);
    - **the live header shows it in the meta line's place** (`live-countdown`): the fit check found no room for both at Larger text; the info bar shows it before the clock, for a channel and a movie (`player-countdown`); main: `computed(() => ramadanCountdown(prayer.settings.value, live.clock.value))` → `LiveApp` (`ramadan`) → `PlayerScreen` → `InfoBar`;
    - strings `ramadan.iftar`, `ramadan.suhoor` (en, ar);
    - e2e `e2e/ramadan.spec.ts` (en, ar, zone Riyadh, the clock pinned in Ramadan 1448, `misfits` at both sizes); mutation 31/31.
  - **PR #249, merged as `6c4826e`.** CI 9/9 on the first run.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **then 69f2** (the Hijri date and its adjust), then 69g `[needs TV]`, then step 70 (the licence's design, 3 legs).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 69**: 69b's block (`hijri.ts`: the table, the adjust −1/0/+1, month names belong in the catalogs), 69e1's "Refined in leg 209" (the Hijri adjust row is 69f's), **69f** (line ~1652): "Refined in leg 213", 69f1's "Built in leg 213", **69f2's bullets** (incl. "The header has no room to spare"), 69g;
   - 68g, 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 212 and 213).
2. **docs/architecture.md** "Built in step 69b", "Built in step 69e1", "Built in step 69f1"; **docs/PLAN-2.md §6.8** ("The Hijri date: an Umm al-Qura table with a ±1 day adjust").
3. **For 69f2** (an option to show the Hijri date, "14 Ramadan 1448", beside the clock in the live header and the info bar; the adjust row −1/0/+1 day that `isRamadan` also follows, so Isha's 120 minutes and 69f1's countdowns move with it), refine first against:
   - `packages/core/src/hijri.ts` (`hijriFromCivil(day, adjust)`, `HijriAdjust`);
   - `apps/tv/src/prayer/prayer-store.ts` (`isRamadan`, `prayerDayTimes`), `apps/tv/src/prayer/ramadan.ts` (69f1), `prayer-clock.ts`;
   - `packages/data/src/prayer.ts` and the profile (leg 213's lean: a new optional profile field `hijri` with `show` and `adjust`, so the date needs no city; memory iptv-data-layer-test-gotchas: leg 195's five-place touch list for a new optional profile field, leg 209's `prayer` touch list);
   - `apps/tv/src/settings/prayer-page.ts`, `PrayerPage.tsx` (where the two rows go; shown before a city is chosen?), the settings rows' pins (`guides-state.test.ts`, `parental-view.test.ts` if Settings' own rows change);
   - `LiveApp.tsx`'s header (the meta line's slot now also holds the countdown) and `PlayerScreen.tsx`'s `InfoBar` head;
   - **the header's measured room** (RELAY 69f2; memory iptv-text-fit-check, leg 213): at Larger text the Arabic header's middle slot is about 312 px (288 with a two-digit-hour clock), the countdown takes up to 299 there: decide where the header's date goes, and check it with `misfits` at both sizes as `e2e/ramadan.spec.ts` does;
   - main.js is at 476.6 of 500 KB: the English month names go in main's catalog (12 short strings), Arabic in ar.js; the date's code must stay small. settings.js is 183.3 of 200.
4. **Memory:** iptv-prayer-times-sources, iptv-ui-test-gotchas (legs 209–213), iptv-text-fit-check (leg 213), iptv-data-layer-test-gotchas, iptv-tv-bundle-polyfills, iptv-store-build-test-copy, iptv-relay-overlap-ci, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-lg-tv-devmode, iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `12c34c2` (RELAY tick 69f1, leg 213's row), `6c4826e` (PR #249's merge), `8767aa4` (69f1).
   - `origin/main` is `6c4826e`; `origin/relay/iptv-20261101-214120` is `8767aa4` (an ancestor of `6c4826e`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. The LG has leg 200's 68d1 build; 68d2 through 69f1 on a TV are unchecked; an HLS archive (66g) is left. Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box, 68g, My teams and the city picker with the own keyboard, Home's "Coming up for you", Settings › "Prayer times" with an alert (Pause and Mute: 69g), and 69d's mute (`__LABLO_TEST__.mute(true)` answers `'device'`; always end with the TV's mute as Lablo found it).
   - Otherwise go on.
3. **Refine 69f2 against the code, then build it** (standard done: tests first, mutation with the hand list written first, e2e en and ar with the clock pinned in Ramadan 1448, the fit check for every new line and row at both sizes (Settings rows: the text-fit walk; the header and the bar: `misfits` in the spec), "press these keys", sizes in the row). Write the refinement into RELAY 69f2 before building. When 69f2 is merged, tick 69f too.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `6c4826e..HEAD` (grep the added lines for password/secret/token/key patterns, emails, private IPs; `git add -N` new files, then `pnpm exec vitest run test/rights-names.test.ts`);
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`). A known flake (memory iptv-ci-media-ffmpeg-apt; the text-fit resumed-player Back flake): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head**; tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).
5. **Then 69g `[needs TV]`**, then **step 70** (the licence's design, 3 legs; PLAN-2 §6.1, §4, §9).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `12c34c2` (RELAY tick 69f1, leg 213's row, 69f2's header note), on `6c4826e` (PR #249's merge), on `8767aa4` (69f1), on `74d99f3` (leg 212's handover).
  - The remote branch is at `8767aa4`; `origin/main` is at `6c4826e`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 213 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 213's build of 69f1 (`8767aa4`'s app);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media` (the generated media: `LABLO_E2E_MEDIA=1` specs run locally), `.cache/engines`;
  - `artifacts/`:
    - leg 213: `mutate69f1.py` (24 unit + 7 e2e, `check` mode; groups `unit`, `e2e`), `mutate69f1-{unit,e2e}.log`, `build69f1.log`, `test69f1.log`, `lint69f1.log`, `typecheck69f1.log`, `e2e69f1-*.log` (`-measure*.log`: the header's widths), `polar213.ts` (the polar-night search); shots `artifacts/screenshots/ramadan-{iftar,suhoor,bar}-*.png`, `ramadan-*-large-*.png`;
    - leg 212: `mutate69e2b.py`; leg 211: `mutate69e2a.py`; leg 209: `mutate69e1.py`, `size69e.mjs`, `size69e1.mjs`; leg 208: `mutate69d*`, `babel-polys69d.ts` (the per-file core-js probe); leg 207: `mutate69c2*`; leg 206: `escape_lines.py`, `cities-review-206.txt`; leg 205: `size69b.mjs`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/`); the earlier runners (`mutate63a.py` is the base).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container left running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–213 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 213):**
  - on CI: PR #249 9/9 on the first run (engines 9m41s, media 15m6s, e2e 12m47s and 13m57s, throttled 2m9s, lint 1m21s, unit 2m40s, web 3m22s), merged as `6c4826e`;
  - locally: `e2e/ramadan.spec.ts` 2/2 three times (en, ar; about 15 s each), full `pnpm test` (415 files, 11,303 passed), `pnpm lint`, `pnpm typecheck`, `build:tv` (main.js 476.6 of 500 KB on Tizen, 461.0 on webOS; ar.js 61.6; settings.js 183.3 of 200), the per-file probe (no new core-js module), mutation 31/31; the shots looked at (English Iftar and Suhoor in the header, the Arabic header at Larger text with «الإمساك بعد 11 س 8 د» beside the title, the English bar at Larger text: "Catch-up · Suhoor ends in 11 h 8 min · 6:22 PM").
- **Not verified:**
  - **69e2a through 69f1 on a TV** (and 68d2–69e1w): no TV answered. 69g: Pause and Mute on both TVs, Voice Guide's rule on the Samsung (`device` mute), the native read.
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`).
  - The prayer times against an authority's table (core was checked against adhan-js tables in 69a); Ramadan 1448's dates against the official Umm al-Qura calendar (the table is ICU's, matching van Gent for 1440–1450).
  - **69d on the TVs:** `tizen.tvaudiocontrol` on the 2020 Samsung, the hide/show restore, the LG's `<video>.muted` (69g).
  - **A native read** of 69f1's two strings (is «الإمساك» right when it counts to Fajr, where some read Imsak as minutes before Fajr; or «الفجر بعد …»?), 69e1's 37 Arabic strings, 69e2a's 14, 69e2b's six, 69c2's four, the GeoNames credit, leg 206's names: Omar's list.
  - Leg 205's list still stands (official Umm al-Qura calendar, MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, the Samsung halves of 66g, 67e, 68g, an HLS archive on the LG, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **The live header is full at Larger text.** Measured in Chromium: the middle slot (the meta line, flex 1) is about 430–450 px in English and about 312 px in Arabic (288 with a two-digit-hour clock); "All channels · 11 channels" needs 360 / 244. A new header line can't sit beside the meta line (`misfits` flags it `cut`); 69f1's countdown takes its place. Size candidate words in place: set an element's `textContent` in `page.evaluate`, read `scrollWidth`, put the text back.
- **The text-fit walk runs on the real clock and the mock's real guide**, so a state tied to a date (Ramadan) gets its own `misfits` check at both sizes in its spec.
- **Several pinned dates in one e2e test:** `page.clock.install({ time })` once (after onboarding), then `page.clock.setSystemTime(time)` + `page.goto(...)` for each later date; `fastForward` within one.
- **`writeProfile(page, { player: { options } })` replaces the whole `player` field**, `player.last` included: the start lands on the live list, not the resumed player. `options.preview: 'off'` keeps the list from playing; `largeText: 'on'` is Larger text.
- **Wait for `movies-screen` `data-status=ready` and `data-pending=0`** before OK on `movies/grid/0`.
- **A property named `at`** makes Babel add `es.array.at` to the file (main has it already through LiveApp's `PreviewColumn({ at })`); new fields are named otherwise (`due`).
- **Fajr's and Maghrib's seconds move together with the longitude** (a fixed offset): a test that needs each rounded up searches for each separately.
- **A "tomorrow has no times" case exists:** 12 December 2032 (Ramadan 1454) at 66.45° N, longitude 18 (polar night begins; `ramadan.test.ts`).
- **A Bash heredoc again turned `\\/` into `\/`** in a Python patch (harmless: Python kept it). Write patch scripts with the Write tool when they hold backslashes.

**Leg 212, still true:**
- **A pinned page clock and live media don't mix:** the controller's watchdog fails a playing live stream as FROZEN when the page clock jumps more than `liveFrozenMs` (6 s) in one go; VOD has no frozen rule. For a prayer alert over live, write the prayer settings into the profile, install the clock 45 s before a minute that `solve` (in `prayer-media.spec.ts`) puts a prayer on, then wait in real time.
- **A new app call to a luna-backed `Platform` method** needs its ACG group in `platforms/webos/appinfo.json`; `tools/build/src/acg.test.ts` catches it only in the full run, and `lab.test.ts` and `platform-files.test.ts` pin the app's groups.
- **Chromium's `Intl` time uses a plain space before AM/PM:** the prayer card joins them with a no-break space (`String.fromCharCode(0xa0)`); e2e expectations build times the same way.
- **The mutation runner has a `media` group** (`LABLO_E2E_MEDIA=1` for `pw(..., 'playback-media')`).
- **Don't edit sources while a local e2e runs** (the dev server serves `apps/tv/src` live).
- **The text-fit resumed-player Back flake** (focus stays `player/actions/0`) comes back on CI now and then: `rerun --failed`.

**Leg 211, still true:**
- **A virtual list draws only its rows in view:** read text on a row out of view while the page is at its top.
- **A pinned e2e clock reaches a prayer by `page.clock.fastForward`** (installed less than `PRAYER_CHECK_MS`, an hour, before the minute). A `page.goto` keeps the fake clock's time.
- **Arabic minutes in e2e:** 10 is «10 دقائق» (few), 15 «15 دقيقةً» (many); Latin digits.
- **A popped navigator screen can be spied on:** assign an own `update` on `nav.top` before BACK.
- **Ending a Playwright run early:** find the `pnpm exec playwright` and `cli.js test` node PIDs, `taskkill //PID <pid> //T //F`.

**Leg 210, still true:**
- **`git merge --ff-only origin/main` fails after a merge when a local commit sits on the pushed head:** `git rebase origin/main`; write shas into RELAY after the rebase.
- **Constants interpolated into `WALK_EXPRESSION`'s template must be declared above it** (TDZ); a new field read in `describeState` needs a `typeof` guard.
- **The alert host's card is modal.** **The clock alerts at the rounded minute**, today's and tomorrow's times only. **The length's words reuse `playerSettings.sleepFor`.**
- **The local engines self-test takes about 13 minutes.**

**Leg 209, still true:**
- **A Settings page that opens main's city picker host must bind its rows to its own screen.** No `dir="auto"` on a settings row's name. A `guides__intro` line with two times is cut at Larger text past about 70 English characters.
- **e2e with a pinned zone and day:** `test.use({ timezoneId: 'Asia/Riyadh' })`, onboard, then `page.clock.install({ time })` and `page.goto(...)`.
- **`Navigator.Screen.zone(id)` returns `ZoneSpec`:** read `.count` with a cast. **A new Settings row moves these pins:** `guides-state.test.ts`, `parental-view.test.ts`. **The text-fit walk loops over `SETTINGS_ITEMS`.**
- **Mutation runner `check` mode** counts each pattern once before a run.

**Leg 208, still true:**
- **Chain dependent steps with `&&`.** **`await controller.stop()` hangs under `FakeClock`.** **A written-but-never-read private field passes lint and typecheck.**
- **`FakeVideo.muted` is a plain field;** `FakeEngine` logs `muted <bool>`.
- **The per-file core-js probe:** `pnpm exec tsx artifacts/babel-polys69d.ts <files>`.
- **Local Playwright project names:** `--project=chromium`; media: `LABLO_E2E_MEDIA=1 … --project=playback-media`.

**Leg 207 and older, still true:**
- **Write, Edit AND the Bash tool's command text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **The app's own keyboard takes no Arabic from `page.keyboard.type`.** **A VirtualList's `renderItem` returns a component node** in VNode tests. **Arabic catalog strings have no Latin letters** (say «التطبيق», not "Lablo").
- **A lazy file's screens are painted through the component it gives; each lazy file with a loading screen needs its own id.** **tsx can't import `apps/tv/src/cities/cities.ts`** (CSS).
- **pnpm 11 updates the lockfile by itself** for a new workspace package: commit it. **`git add -N`** puts new files in `git ls-files` for the names scan.
- **No team, league or broadcaster names anywhere the scan reads** (`test/rights-names.test.ts`).
- **Don't pass `-c core.hooksPath=…` to git.** **The text-fit walk fails at XX:59** in its guide step: rerun after the hour.
- **A vitest mutant "killed" with every test passing** died by an unhandled error: grep `killed` lines without `failed`.
- **A new `__LABLO_TEST__` member goes in three places:** `test-hook.ts`, `env.d.ts`, `e2e/lablo-test.d.ts`. **Run vitest from the repo root.**
- **settings.js can import main-side modules free; main must never import a settings.js or cities.js module** (types only).
- **Settings has 16 rows** ("Prayer times" row 6). **Settings › Player has 10 rows.** **The prayer page's rows:** 0 city, 1 method, 2 Asr, 3 far north, 4 Fajr, 5 Sunrise, 6 Dhuhr, 7 Asr, 8 Maghrib, 9 Isha; a prayer's page: 0 "Move the time", 1 "Alert", 2 "For" (Pause or Mute only).
- **An i18n line with `{channel}` or `{city}` isolates the name with bidi marks;** e2e strips them with `stripIsolates`.
- **The mock's `lablo.test1` feeds two live channels** (101 and 112). Channel 109 has no guide; 108 no logo. 101 has seven days of archive and 60-minute slots aligned to the hour.
- **A redundant guard can't die in mutation:** remove it before the run. **A fast e2e kill can be real or a flake:** always do the unmutated control run; never run mutation while a local e2e runs; wait for `DONE`.
- **A preview starts 600 ms after any rest on the live list.** The synthetic live stream opens for about 44 s before it fails (a page-clock jump fails it at once).
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **A test that names a constant the code doesn't export yet can hang vitest:** add stubs first.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **CI scope:** an `apps/tv/src/player`, `apps/tv/src/prayer` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` or `packages/core` change runs all 9; `pnpm-lock.yaml` runs all 9.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** **`gh pr merge` can get a GraphQL 500 and not merge:** use the REST PUT.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **Main-safe code at Chromium 68:** avoid `JSON.stringify` (+4.9 KB), a `Uint8Array` value, core's `search.ts`/`normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, CSS `min()`/`max()`, `Intl.DisplayNames`. Free: `trim`, `.split(`/`.join(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `async`/`await`, `Object.values/entries/keys`, `padStart`, `.sort(`, `.filter(`, `.some(`, `.every(`, `indexOf`, `normalize`, `?.`, `??`, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, `Number.isSafeInteger`/`isInteger`, `Math`, `Date.UTC`, `localStorage`.
- **The root tsconfig checks `test/` and `e2e/` without JSX;** a module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **The full `pnpm test` can fail timing tests under load:** rerun those files alone first.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h; check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …` (no RW/FF: `artifacts/lg-drive.ts keys RW`), `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`; own keyboard: `artifacts/lg-drive.ts type <text>` then `tap Done`. Mute Lablo after every launch (`artifacts/21L-tools/mute.js`); put Fit and English back after checks.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid (ports 9998, 8080).

**Build and CSS:**
- **After a change to VirtualList, ListRow, row or tile CSS, or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI.
- **Budgets now:** Tizen main.js 476.6 of 500 KB (webOS 461.0); settings.js 183.3 of 200; ar.js 61.6; cities.js 114.0; workers: query 116.7, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its loader in main, a loading screen with its own id. Never set ms budgets from this PC.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:** one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file 2>&1; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`. CI has 9 checks, about 15 min. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back. `gh run rerun <run> --failed` once the run is done (repo public). A failure in every locale of one spec is not a flake.
- `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e.
- **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …`.
- **Python:** `newline=""` and `python -X utf8`; patch scripts with the Write tool when they hold escapes; backslashes with `chr(92)`; `&&` between dependent commands. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: `read -t N < /dev/zero`. A foreground Bash call over 10 minutes moves to the background by itself.
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree;** harmless (use absolute paths).
- **Downloads** go in the job's tmp folder, each in its own empty directory; run Python on them with `-I`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`. `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only. **No team, league or broadcaster names.** Third-party data needs its licence notice beside it and, when it ships, in the app (`GEONAMES_CREDIT`).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e, 68g and 69g are `[needs TV]`.

## Open decisions and gates
- **Jerusalem in the city list (Omar's call; not blocking):** 1. leave it out (today); 2. «القدس» / "Jerusalem" under Palestine (East Jerusalem's coordinates); 3. under Israel (GeoNames' own row, adds Israel to the country table). A hand entry in `tools/cities/src/hand.ts` plus `pnpm cities` adds it either way.
- **Leg 213's calls (reversible, none blocking):** the header's countdown takes the meta line's place while it shows (the rail's chip keeps the group and its count); Suhoor's Arabic line «الإمساك بعد …» (counts to Fajr; native read); no option to turn the countdowns off (they need a city chosen); not on the corner clock, the guide, Home or the movies; 69f split in two; 69f2's lean: a separate `hijri` profile field.
- **Leg 212's calls:** a preview counts as playing for Pause; a hide closes notice cards too; Mute needs a stream that sounds and isn't muted already, else a notice; the webOS app declares `settings.query`.
- **Leg 211's calls:** a prayer whose alert is taken off and put back within its length alerts again; the text-fit walk checks the prayer card through the test hook.
- **Leg 210's calls:** the 69e2 split; the card modal for the alert's whole length; one button per kind; lengths 5, 10, 15, 20, 30 min (10 default), a notice's card 10 min; a new city keeps the alerts; the clock covers today and tomorrow.
- **Leg 209's calls:** the maths in main; the profile's `prayer` shape; a new city brings its country's method and drops the minutes; Asr standard for every country; times in the TV's zone even for a far city; the Hijri adjust row in 69f (now 69f2); "Far north" offers all three rules with `middle` default; the method names shown short.
- **Legs 199–208's calls:** as listed in RELAY's rows.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js, now at 95%).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake.

## Checks for Omar
1. **Jerusalem (decision above):** answer 1, 2 or 3.
2. **69f1, press these keys** (`pnpm mock`, `pnpm dev`, the mock's source added, the PC's clock set to 22 February 2027, 14:00, Riyadh's zone): Settings › "Prayer times" → Makkah; Back to the live list: the header says "Iftar in 4 h 2x min" where "All channels · 11 channels" was; OK on channel 1: the info bar says it before the clock. After Maghrib: "Suhoor ends in …". `?locale=ar-SA`: «الإفطار بعد …», «الإمساك بعد …». Without a city, or out of Ramadan: the meta line as before. Without changing dates: `pnpm exec playwright test e2e/ramadan.spec.ts --project=chromium`, then `artifacts/screenshots/ramadan-*.png`.
3. **69e2b, press these keys** (`pnpm mock:media` once, `pnpm mock` with the media, `pnpm dev`, the mock's source added): Settings › "Prayer times" → Makkah → a prayer's page → "Alert" RIGHT twice: Pause, "For" 5 minutes; "Move the time" until the prayer is a minute or two away; Back to the live list; Movies → a film → Play. At the minute: the card "Paused until …" over the paused film; OK ("Resume now") plays it on. Again with Mute: "Sound off until …"; OK ("Sound on"). Again with Pause on channel 1 (catch-up): held at the minute; "Resume now" plays from the pause minute. `?locale=ar-SA`: the same in Arabic. Without waiting: `LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/prayer-media.spec.ts --project=playback-media`.
4. **69e2a, press these keys:** as in RELAY 69e2a's "Built in leg 211" (Notice on a prayer's page; the card at its minute; OK closes it).
5. **69e1w (nothing to press):** `artifacts/engines/onboarding-chrome68-tizen-ar-cities.png` and `-prayer.png`.
6. **69e1, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" → "Choose your city" → OK → type `mecca` → OK → OK on Makkah: ten rows, Umm al-Qura, today's six times; OK on Isha → RIGHT three times: "3 min later"; Back; the Method row, RIGHT: Muslim World League. `?locale=ar-SA`: the same in Arabic.
7. **Native read (Arabic):** 69f1's «الإفطار بعد 2 س 14 د» and «الإمساك بعد 45 د» (it counts to Fajr: is «الإمساك» right, or «الفجر بعد …»?); 69e1's strings, 69e2a's 14 and 69e2b's six in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`): especially «حساب العصر» / «الجمهور» / «الحنفي», «خطوط العرض العليا», «سُبع الليل», «زاوية الشفق», «اضبطه على وقت مسجدك المحلي», «التنبيه», «إشعار», «إيقاف مؤقت», «كتم الصوت», «المدة», «حان وقت الصلاة: … في …», «متوقف مؤقتًا حتى …», «الصوت مكتوم حتى …», «… لأن كتم الصوت سيُسكت الدليل الصوتي أيضًا» (is «الدليل الصوتي» Samsung's Arabic name for Voice Guide?), «… لأن هذا التلفاز لا يستطيع كتم صوت التطبيق وحده», «استئناف الآن», «تشغيل الصوت».
8. **69d, press these keys** (`pnpm dev`, the console): play a channel; `__LABLO_TEST__.mute(true)` answers `"stream"` and the sound stops; CH+/CH− zap silently; Back: the preview is silent; `__LABLO_TEST__.mute(false)` brings the sound back.
9. **69c2's picker** (`__LABLO_TEST__.openCityPicker().then(console.log)`; `springfield` → five rows with states; `مكة` → Makkah; About's GeoNames line), and the **native read** of 69c2's four strings, the credit and leg 206's names.
10. **69a–69c1, 69f1 and 68f (no screen):** `pnpm exec vitest run packages/core/src/prayer-times.test.ts packages/core/src/hijri.test.ts apps/tv/src/cities apps/tv/src/prayer/ramadan.test.ts test/rights-names.test.ts` pass.
11. **Earlier "press these keys"** for 68e2 back to 66c: as in leg 205's list (RELAY rows 184–205).
12. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
13. **On the real TVs:** 69e2b's Pause and Mute and 69d's mute on the Samsung and the LG (69g); the countdowns (69f1) on a TV; the Samsung halves of 66g, 67e, 68g; 68d2–69f1 and the picker on a TV; an HLS archive on the LG; the LG's 2 h soak; the Samsung's 39s7 inflow rule, step 21's zaps and soak, step 58's Larger text; Audio Guidance (step 86).
14. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`; the Arabic texts' native read (RELAY rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1, 68e1, 68e2, 69c1, 69c2, 69e1, 69e2a, 69e2b, 69f1). **LG's ACG:** the app's manifest lists `settings.query` beside `deviceinfo.query`.
15. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (tomorrow);
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names are `DATABASE_URL`, `R2_ACCOUNT_ID` (read at build too), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 token, Object Read & Write on the pairing bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `LABLO_RATE_SECRET` (32+ characters). Also a second, public R2 bucket on a custom domain for the speed file and the test stream. He puts the values in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them).
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app. Lablo was left running there (muted).
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent, the store docs' placeholders. The privacy text must name funnel telemetry, and the chosen city for prayer times (kept on the TV, sealed in the backup). The speed test downloads up to 25 MB per check. About will need the adhan-js MIT notice only if its data ships (today test data only). **GeoNames (CC BY 4.0) is credited** on About and in the terms (`GEONAMES_CREDIT`).
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-three CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
  - Candidate 72 (leg 203): no team, league or broadcaster names in code, tests or store copy; `test/rights-names.test.ts` enforces it.
  - Candidate 73 (leg 206): `pnpm cities` regenerates the city list by hand (never CI); a new lazy file's `import()` lives in main, its screens are painted through the component it gives, with a loading screen id of its own.
