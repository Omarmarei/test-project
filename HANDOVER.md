# Lablo IPTV: relay leg 208 opening prompt (written by leg 207, 2026-11-30)

You are leg 208 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–206** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a, 69b, 69c1. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 475 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 207 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g skipped.
  - **Step 69c2 refined, built and merged** (RELAY "Refined in leg 207" and "Built in leg 207" under 69c2; architecture.md "Built in step 69c2"). **69c2 is ticked; 69c is done** (69c1 + 69c2).
    - **The picker** in cities.js: `apps/tv/src/cities/city-picker.ts` (state: screen `city-picker`, zones `field`/`results`, `CITY_PICKER` sizes, rows 72 px, 9 visible; `CITY_JOIN` ", " / "، "; `cityWhere`; `line(city, language)` gives name/region/country, the region only where the shown name repeats in its country in that language), `CityPicker.tsx` (`CityPickerScreen`, `CityRow`, `cityHint`), `city-picker.css`. Each text change runs `book.search` (at most 50 rows). OK on a row answers the `City`; Back in the rows goes to the field, on the field answers null; a second open answers the first caller null.
    - **The file shape:** `openCities()` gives `CitiesFile` { book, createPicker(options without book), Picker, screens: ['city-picker'] }. Main's `apps/tv/src/lazy/cities-file.ts`: `createCitiesLoader<T>`, `loadCitiesFile()`, `loadCities()` (the book), `createCityPickerHost({ nav, platform, load?, timers? })` → { file: LazyFile<OpenedCities>, pick(answer) } with its own loading screen `CITIES_LOADING = 'cities-loading'`. `createLazyFile` takes `id` (default `LOADING_SCREEN`) and exposes `id`. LiveApp (`cities` prop) paints whichever lazy file's loading screen is on top, and the picker once loaded. main.tsx makes the host after the live screen (`cityPicker`).
    - **The test hook** `__LABLO_TEST__.openCityPicker()` resolves with the picked city's id (null on Back, or before the live screen); in test-hook.ts, env.d.ts, e2e/lablo-test.d.ts. 69e's Settings page replaces it as the way in.
    - **GeoNames' credit** (`GEONAMES_CREDIT` in `packages/protocol/src/legal.ts`, en and ar, with the licence's address) on About's info page (`LEGAL_CHROME.credits`, testid `about-credits`) and as the terms' last section's third paragraph.
    - **Data fixes:** `tools/cities/src/select.ts`'s `displayArabic` keeps the part before a comma (15 North American Arabic names carried ", state"); `hand.ts` excludes Milford, CT's duplicate "balance" row (7160204). `pnpm cities` again: **2,309 cities**.
    - **Sizes:** cities.js 113.8 KB of 200; main.js Tizen 459.6 (+1.0), webOS 445.8; settings.js 173.2 (+0.5); ar.js 57.0; workers unchanged.
    - **PR #243, merged as `1839e66`** (green on the first run, 9/9). Mutation 53/53 (`artifacts/mutate69c2-list.md`). `pnpm test` 10,871 passed (407 files).
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **then step 69d, "Mute"** (refine it first: notes below). Then 69e (prayer settings and alerts: the picker's real way in, and the engines walk that types a city on Chromium 68), 69f (Ramadan), 69g `[needs TV]`.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 69**: its "Refine first against" list (62a, format.ts and ADR-011, `player-memory.ts`, `packages/player/src/engine.ts`, config.xml's privileges, `tools/build/src/acg.ts`), 69a's "Built in leg 204", 69b's "Built in leg 205", 69c1's "Built in leg 206", **69c2's "Refined in leg 207" and "Built in leg 207"**, and 69d–69g;
   - 68g, 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 206 and 207).
2. **docs/architecture.md** "Built in step 69c2"; **docs/PLAN-2.md §6.8**.
3. **For 69d (mute):**
   - `packages/player/src/engine.ts` (the engine interface: load/play/pause/seek/stop/setRect/setFit/tracks/suspend/resume; **no mute yet**);
   - `packages/player/src/html5-engine.ts` (around line 431: an autoplay refusal sets `video.muted = true` itself: a mute API must not fight it, and unmute must not undo a mute the viewer chose);
   - `packages/player/src/fallback-engine.ts`, `fake-engine.ts`, `fake-video.ts` (records `muted`), `controller.ts` (what the controller exposes);
   - `packages/platform-tizen/src/avplay-engine.ts`, `avplay.ts`, `fake-avplay.ts` (**AVPlay has no mute of its own** as far as leg 207 saw: confirm against Samsung's AVPlay API reference);
   - the Tizen route candidate: `tizen.tvaudiocontrol.setMute()` / `isMute()` with the privilege `http://tizen.org/privilege/tv.audio`. It mutes **the TV itself** (the TV's own mute indicator; it stays muted if Lablo dies or is hidden): confirm the privilege level and behaviour in Samsung's TVAudioControl docs, and decide how Lablo restores it (on unmute, hide, exit, and at the next start if a mute of Lablo's is still on);
   - webOS: `<video>.muted` (no luna call, so no ACG group: `tools/build/src/acg.ts` stays as is);
   - `platforms/tizen/config.xml` (privileges now: tv.inputdevice, internet, unlimitedstorage, productinfo, and the rest on lines 18–24) and whatever pins the privileges (`checkConfigXml` in tools/build, `release:check`);
   - `artifacts/21L-tools/mute.js` (how the legs mute Lablo on the LG: a hint for the webOS side).
4. **Memory:** iptv-prayer-times-sources (updated this leg), iptv-store-build-test-copy (updated), iptv-ui-test-gotchas (updated), write-tool-raw-unicode-escapes (updated), iptv-tv-bundle-polyfills, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, use-write-tool-for-doc-batches, iptv-samsung-tv, iptv-lg-tv-devmode, iptv-tv-autonomous-muted, iptv-playwright-chromium-media.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `16af829` (RELAY tick 69c2, leg 207's row), `1839e66` (PR #243's merge), `eed0665` (69c2).
   - `origin/main` is `1839e66`; `origin/relay/iptv-20261101-214120` is `eed0665` (the docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. On the LG only an HLS archive (66g) is left; 68d2/68e1/68e2/69c2 on a TV are unchecked (the LG has leg 200's 68d1 build). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box on AVPlay, 68g (`__LABLO_TEST__.scanGuides('news')` with a large guide; a reminder's alert over AVPlay), My teams with the own keyboard, Home's "Coming up for you", the city picker with the own keyboard.
   - Otherwise go on.
3. **Refine 69d, write the refine into RELAY under 69d, then build it** (standard done). Questions the refine must answer (from the files above and Samsung's docs; read pages with the web-fetch agent and quote them):
   - the engine API: `mute(on)` / `muted()` on `PlaybackEngine`, or one controller-level call? Where the state lives across zaps and engine swaps (fallback engine, preview box vs full player);
   - AVPlay: any mute of its own? If not, `tizen.tvaudiocontrol` (privilege, level, whether a TV certification note applies) and the restore rules; or, as a fallback, pause instead of mute on AVPlay (Omar's alert choice "Mute" would then pause there: a decision with trade-offs → needs-you if it comes to that);
   - the viewer's own mute: Lablo has none today; 69d adds only what 69e's alert needs (mute for a length, then unmute or OK), not a mute key, unless the refine finds a reason;
   - tests: fake-video's `muted` log, fake-avplay, a Tizen fake for tvaudiocontrol; a bundle check that the Chromium 68 build carries no new polyfill.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `1839e66..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep the failure mark) and the trace (`gh run download <run> --name playwright-report-N`). For a known flake (memory iptv-ci-media-ffmpeg-apt): public again, then `gh run rerun <run> --failed`. For a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `16af829` (RELAY tick), on `1839e66` (PR #243's merge), on `eed0665` (69c2), on `005cd12` (leg 206's handover).
  - The remote branch is at `eed0665`; `origin/main` is at `1839e66`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 207 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 207's build (with the picker; the LG still has leg 200's 68d1 build installed);
  - `.cache/geonames/` (cities15000.zip, alternateNamesV2.zip of 2026-11-29, countryInfo.txt), `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - leg 207: `mutate69c2.py`, `mutate69c2-list.md` (with results), `mutate69c2-unit.log`, `mutate69c2-e2e.log`, `build69c2.log`, `lint69c2.log`, `typecheck69c2.log`, `test69c2.log`, `e2e69c2-*.log`; screenshots `artifacts/screenshots/city-picker-*.png` and `artifacts/screenshots/text-fit/*-city-picker-*.png`;
    - leg 206: `mutate69c1*`, `escape_lines.py` (re-escape non-ASCII on given lines), `cities-review-206.txt`; leg 205's `mutate69b*`, `size69b.mjs`; leg 204's `mutate69a*`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/` with mute.js, heap.mjs…);
    - the earlier runners (`mutate63a.py` is the base), `size68d1.mjs`, older files (`67b-ui.patch`, `67b2-draft/`: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–207 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 207):**
  - on CI: PR #243's first run green (9/9: engines 10m28s, media 13m7s, e2e 10m42s and 13m14s, throttled 2m7s, lint 1m30s, unit 2m39s, web 3m12s), merged;
  - locally: lint (whole repo), typecheck (root and packages); `pnpm test` 10,871 passed (407 files, 14 skipped as before), the names scan with the new files tracked; mutation 53/53; `build:tv` (the picker's CSS in app.css for both stores, `lazyProblems` passes, the budget lines above); e2e `city-picker.spec.ts` 4/4 (en/ar; cities.js's loading screen held 2 s; Springfield's states; Makkah by «مكة» and "mecca"; no match; a pick answers Riyadh's id; Back answers null; the own keyboard), the text-fit walk 4/4 with the picker (both sizes, the longest rows), `about.spec.ts` (the credit fits), `tv-bundle.spec.ts` 14/14; screenshots read by eye (Arabic rows read right to left, the name at the row's start).
- **Not verified:**
  - **The folding and the picker on Chromium 68 itself** (CI's engines job ran the existing walk on 68; no walk types a city yet: 69e).
  - **A native read** of the four new Arabic strings («اختر مدينتك», «المدينة», «اكتب بداية الاسم بالعربية أو الإنجليزية», «لا توجد في القائمة مدينة تبدأ هكذا.»), the Arabic credit, and leg 206's 149 written and 24 corrected names: Omar's list.
  - **GeoNames' own Arabic for the smaller towns** (15,000–50,000): rules only.
  - Leg 205's list still stands: the official Umm al-Qura calendar itself; primary authorities' tables for MWL, ISNA, Egypt, Karachi; the engines' bidi probe with leg 203's string locally; main's `onGuides`/`onCatalog` runs of "Remind me of all"; 68d2, 68e1, 68e2 and 69c2 on a TV; the Samsung halves of 66g, 67e, 68g; an HLS archive on the LG and an archive's end on either TV; black flashes by eye; timers while hidden; the TV's own screensaver after a rested preview; real providers (HLS sessions vs `max_connections`, archive lag, paused live connections); pointer users on the LG; the real services of step 34; a 2026 Samsung's user agent; the stores' answers; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **The Write tool decoded a backslash-u escape even inside a raw Python string** in a mutation runner (the Arabic comma's escape in `select.ts`'s pattern): count every mutation pattern against its file before the run (load the runner, check each `old` occurs once), and rebuild such a line with `chr(92)`.
- **The app's own keyboard takes no Arabic from `page.keyboard.type`** (non-ASCII arrives as inserted text): click its letter keys. **Onboarding with `&keyboard=own` breaks `typeInto`:** onboard without it, then `page.goto('/?locale=…&keyboard=own')`.
- **A VirtualList's `renderItem` returns a component node** in VNode tests: draw it with `(node.type)(node.props)`.
- **A slow lazy file on the dev server:** `page.route(/\/src\/cities\/cities\.ts/, …)` held 2 s shows the loading screen's spinner.
- **A catalog message of placeholders and punctuation only** fails `catalogs.test.ts` (it wants an Arabic letter): join data in code (`CITY_JOIN`).
- **Two flex items** (name, then the rest) are separate bidi paragraphs: an English name in an Arabic row needs no marks.
- **A lazy file's screens are painted through the component the file gives** (settings.js's `LoadedSettings`, cities.js's `CitiesFile`), and **each lazy file with a loading screen needs its own screen id**.
- **tsx can no longer import `apps/tv/src/cities/cities.ts`** (it pulls the picker's CSS): for a data query import `city-book.ts`, `cities-data.ts` and `countries.ts` by `file:///D:/…%20…` URL.
- **GeoNames:** Arabic names of some North American towns carry ", state" (now cut); US consolidated cities have a duplicate "(balance)" row; NYC boroughs and Istanbul/Ankara/İzmir districts are in the list by the rules; "Washington" (DC) has no Arabic name.

**Leg 206, still true:**
- **Write, Edit AND the Bash tool's command text decode backslash-u escapes** (Arabic ranges in regex literals; a Python heredoc's escapes too). What works: placeholders filled by a Write-tool Python script that builds the backslash with `chr(92)`, or `artifacts/escape_lines.py <file> <line>...` after writing.
- **A Python heredoc patch with escaped newlines or quotes broke again:** write every patch script with the Write tool.
- **pnpm 11 updates the lockfile by itself** when a new workspace package appears: commit it.
- **tsx with an absolute Windows import path** needs `file:///D:/...%20...` URLs.
- **GeoNames' Arabic:** LRM marks, presentation forms, «ناحية/قضاء/بلدية» prefixes, loose endings, wrong preferred names, right names flagged historic or colloquial, Persian letters (`select.ts` and `hand.ts`). Jerusalem is out of the list until Omar answers (below).
- **38 US city names repeat** (five Springfields): US and Canadian rows carry the state or province.
- **Give each refusal test case exactly one fault** (a mutant survived when the input tripped the same error by another path).
- **`git add -N`** puts new files in `git ls-files`, so the names scan reads them before the commit.
- **The RELAY CONTEXT CHECK fires at about 450k.**

**Leg 205 and older, still true:**
- **Node 22's ICU (CI) carries the same `islamic-umalqura` data as Node 24's** for 1440–1500 AH.
- **praytimes.org's regions:** MWL "Europe, Far East, parts of US"; ISNA "North America"; Egypt "Africa, Syria, Lebanon, Malaysia"; Umm al-Qura "Arabian Peninsula"; Karachi "Pakistan, Afghanistan, Bangladesh, India".
- **A lazy file may depend only on main** (`amd-loader.ts`): a lazy file's `import()` belongs in main.
- **An equivalent mutant hides in a NaN guard:** write the plain form and say why.
- **adhan-js has only 8 published tables**; **a test that reads expected values from the table under test is a shared oracle** (pin literals); **a range guard needs an input where the maths would otherwise succeed**; **`resolveJsonModule` is on**.
- **No team, league or broadcaster names anywhere the scan reads** (memory iptv-rights-names-rule; invented sample names: LBO, ORB, Falcon Sports, Al Sahel / الواحة…). City names are left out of the scan on purpose. **The names scan reads `git ls-files`.**
- **NFKD splits Arabic أ إ آ into ا plus U+0653–U+0655:** a tashkeel removal range must reach U+065F.
- **Don't pass `-c core.hooksPath=…` to git.**
- **The text-fit walk fails at XX:59** in its guide step: rerun after the hour.
- **A vitest mutant "killed" with every test passing** died by an unhandled error: read the runner's tail.
- **Home's `close()` keeps `status` and `dispose()` keeps `screen`;** **`signal.subscribe` runs its callback untracked;** **the tile caption at Larger text is 232 px wide;** **e2e "Today" checks compute the local day in node;** **`pnpm build:tv` segfaulted once** (rerun).
- **My teams' text page rows:** row 0 the switch, row 1 "Stop following", matches from row 2. **A text-fit look that stores reminders must take them out after.**
- **A new `__LABLO_TEST__` member goes in three places:** `apps/tv/src/test-hook.ts`, `apps/tv/src/env.d.ts`, `e2e/lablo-test.d.ts`.
- **Run vitest from the repo root** (`pnpm exec vitest run apps/tv/src/...`).
- **settings.js can import main-side modules** at no settings.js cost; **main must never import a settings.js or cities.js module** (types only).
- **A dialog over a screen with a VirtualList:** draw the list on the screen's own `Screen`.
- **`toHaveBeenCalledWith(x)` fails for a call `(x, undefined)`.**
- **A new Settings page touches many places** (settings-state.ts and SettingsScreen.tsx; pins in `guides-state.test.ts`, `parental-view.test.ts`, the two fakes, `unmatched-screen.test.ts`). **Settings has 15 rows** ("My teams" row 5, "Reminders" row 4). **Settings › Player has 10 rows** ("Accessibility" row 9).
- **An i18n line with `{channel}` isolates the name with bidi marks.** **The Arabic catalog test needs an Arabic letter in every Arabic string.**
- **A JSX view costs:** measure a module with `artifacts/size68d1.mjs` (or `size69b.mjs` for a plain module).
- **`normalize.ts` and core's `search.ts` have typed arrays:** keep them in workers.
- **The mock's `lablo.test1` feeds two live channels** (101 and 112). Channel 109 (adult) has no guide; 108 (radio) has no logo.
- **An empty list zone's focus path is `<screen>/<zone>/-1`.**
- **Settings' intro line is one line** (about 97 English characters at Larger text). **The wide dialog's buttons wrap** (about 1,104 px).
- **A redundant guard can't die in mutation:** remove it before the run.
- **A fast e2e kill can be real, or a flake:** always do the unmutated control run. Never run mutation while a local e2e runs; wait for the runner's `DONE` line.
- **A preview starts 600 ms after any rest on the live list.** The synthetic live stream opens for about 44 s before it fails.
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **A test that names a constant the code doesn't export yet can hang vitest:** add stubs first. A hung vitest: `taskkill /PID <pid> /T /F`.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` or `packages/core` change runs all 9; a new package under `packages/` fails `test/ci-changes.test.ts` until listed; a `.github/` change runs every job; `pnpm-lock.yaml` runs all 9.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e or a mutation run is going.
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise;** for long waits store an answer on `window` and poll it (the picker e2e's `__picked`).
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js, cities.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), core's `search.ts` and `normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (use `Object.prototype.hasOwnProperty.call`); CSS `min()`/`max()`; `Intl.DisplayNames` (Chromium 81+).
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `async`/`await`, `Object.values`/`entries`/`keys`, `padStart`, `.sort(`, `.filter(`, `.some(`, `.every(`, `indexOf`, `normalize`, optional chaining, `??`, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, CSS `calc()`, `Number.isSafeInteger`, `Number.isInteger`, `parseInt`, `Math` functions, `Date.UTC`.
  - Write ES2019, with UI text from the catalogs.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs.
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone first.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …` (no RW/FF: `artifacts/lg-drive.ts keys RW`; a hidden bar eats the first key), `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`; typing on the own keyboard: `artifacts/lg-drive.ts type <text>` then `tap Done`. Mute Lablo after every launch (`artifacts/21L-tools/mute.js`); put Fit and English back after checks.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid (ports 9998, 8080).

**Build and CSS:**
- **After a change to VirtualList, ListRow, row or tile CSS, or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker). (69c2's rows are the picker's own CSS, not ListRow's; CI's engines job passed.)
- **Budgets now:**
  - Tizen main.js 459.6 of 500 KB (webOS 445.8);
  - settings.js 173.2 of 200; ar.js 57.0 of 200; **cities.js 113.8 of 200**;
  - workers: query 113.9, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its loader in main, a loading screen (with its own id) where a screen waits on it, and gets its budget line by itself. e2e can't import a module that imports CSS. Never set ms budgets from this PC.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:** one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done` (start only one); wait about 20 s after `gh pr create` or a push, then check the checks show as pending. CI has 9 checks, about 13–17 min. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
- `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`; write patch scripts with the Write tool; build backslashes with `chr(92)`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`. No `prettier` binary in the repo (lint is eslint). This shell's `date` prints "EST" but shows local wall time. A foreground Bash call over 10 minutes moves to the background by itself (don't start a second waiter on the same thing).
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless.
- **Downloads** go in the job's tmp folder, each in its own empty directory; run Python on them with `-I`, scripts kept in another folder, paths passed as arguments.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value. **No team, league or broadcaster names** (the names test enforces it). Third-party data needs its licence notice beside it (`apps/tv/src/cities/README.md` for GeoNames, `packages/core/test/prayer/README.md` for adhan-js) and, when it ships, in the app (`GEONAMES_CREDIT`).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e, 68g and 69g are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Jerusalem in the city list (Omar's call; not blocking):**
  1. Leave it out (today's state).
  2. List it as «القدس» / "Jerusalem" under Palestine (East Jerusalem's coordinates).
  3. List it under Israel (GeoNames' own row), which adds Israel to the country table.
  A hand entry in `tools/cities/src/hand.ts` plus `pnpm cities` adds it either way (option 2 needs an "include" entry: `PPLX` is left out by rule).
- **Leg 207's calls (reversible, none blocking):** the picker in cities.js; rows joined in code; the state only where the shown name repeats in that language (Illinois' Springfield, spelled its own way in GeoNames' Arabic, shows none in Arabic); an Arabic name cut at a comma; the duplicate Milford row out; the credit in About and the terms now; the Chromium 68 typing walk moved to 69e.
- **Leg 206's calls:** the thresholds as refined; towns under 50,000 only with GeoNames' Arabic name; left out by feature code: `STLMT`, `PPLW`, `PPLQ`, `PPLH`, `PPLS` (and `PPLX`); excluded rows (Sultanah, "Douane", Ţarīf Kalbā, duplicates); English names kept from GeoNames ("Makkah", "Madinah", "Kuwait City"), Mecca/Medina as search words; "Türkiye"; «عُمان» / «عمّان»; US and Canadian rows carry the state or province.
- **Leg 205's calls:** 69b's adjust outside −1/0/+1 answers `null`; default methods from praytimes.org's regions, with JO, PS, IQ under `egypt` and France/Turkey under `mwl`.
- **Legs 199–204's calls:** as listed in RELAY's rows.
- **69d may raise one:** if AVPlay can't mute except through the TV's own mute (`tvaudiocontrol`), whether "Mute" on a Samsung mutes the TV (and restores it) or pauses instead. Bring it as a needs-you with the trade-offs only if the refine can't settle it safely.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **settings.js headroom:** about 27 KB. **main.js headroom:** about 40 KB (69's prayer maths and Hijri table may land in main or in the extras worker: 69e decides).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. **The speed thresholds** (25 / 10 / 3 Mbit/s), **Start over's live edge** (2 minutes): constants. **The limiter fails closed.** **Preview deployments at step 34:** own database or none.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap.

## Checks for Omar
1. **Jerusalem (decision above):** answer 1, 2 or 3.
2. **69c2, press these keys** (`pnpm dev`, desktop browser, a source added so the live screen shows):
   - in the console: `__LABLO_TEST__.openCityPicker().then(console.log)` → "Choose your city" opens on the field;
   - OK, type `springfield` → five rows with MO, MA, IL, OR, OH; DOWN through them; Back → the field;
   - OK, replace the text with `مكة` (or `mecca`) → "Makkah, Saudi Arabia"; DOWN, OK → the console logs 104515 and the live screen is back;
   - open it again, Back on the field → the console logs null;
   - add `?locale=ar-SA` → Arabic rows, the name at the right; `&keyboard=own` → the app's keyboard;
   - Settings › "About Lablo" › the first row: the GeoNames line under the disclaimer.
3. **Native read (Arabic):** 69c2's four strings and the credit (in `apps/tv/src/i18n/ar.ts` under `cities.` and `GEONAMES_CREDIT.ar` in `packages/protocol/src/legal.ts`); leg 206's names in `tools/cities/src/hand.ts` (149 written, the unsure ones first: حاجياوة, سوق أربعاء الغرب, المقارسة, امبره, تغانمين, بن جرار, ناصر; 24 corrected) and the 52 country names in `apps/tv/src/cities/countries.ts` (`artifacts/cities-review-206.txt` lists every Arab city's chosen name next to GeoNames' own); whether «سبرينج فيلد» / «سبرينغفيلد» should be one spelling.
4. **69c1 (no screen):** `pnpm exec vitest run apps/tv/src/cities` passes. In `pnpm dev`, `__LABLO_TEST__.findCities('مكة').then(console.log)` gives Makkah first.
5. **69b (no screen):** `pnpm exec vitest run packages/core/src/hijri.test.ts` passes (30); `hijriFromCivil({ year: 2026, month: 11, day: 30 })` gives 20 Jumada al-Akhirah 1448.
6. **69c's calls:** the city thresholds; whether Jordan, Palestine or Iraq should default to another method than Egypt's; a missing country.
7. **69a (no screen):** `pnpm exec vitest run packages/core/src/prayer-times.test.ts` passes (47). **69a's calls:** "Gulf" is Kuwait and Qatar; Umm al-Qura's Isha is 120 minutes in Ramadan.
8. **68f (no screen):** `pnpm exec vitest run test/rights-names.test.ts` passes; skim its list and the "left out on purpose" comment.
9. **Press these keys for 68e2, 68e1, 68d2/68d1, 68c, 68b2/68b1, 67d2–66c:** as in leg 205's list (RELAY's rows 184–205).
10. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
11. **On the real TVs:** the Samsung halves of 66g, 67e and 68g; 68d2, 68e1, 68e2 and the picker on a TV; an HLS archive on the LG; the LG's 2 h soak; the Samsung's 39s7 inflow rule, step 21's zaps and soak, step 58's Larger text; Audio Guidance (step 86).
12. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: the lists in RELAY's rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1, 68e1, 68e2, 69c1 and now 69c2.
13. **Release:** `pnpm release:check --no-build`.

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
- **Counsel:** the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry. The speed test downloads up to 25 MB per check: worth a line in the help text. About will need the adhan-js MIT notice only if its data ships (today test data only). **GeoNames (CC BY 4.0) is now credited** on About's info page and in the terms (`GEONAMES_CREDIT`, step 69c2): counsel may reword it, keeping the source, the licence and its address, "changed", and "as is".
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-three CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
  - Candidate 72 (leg 203): no team, league or broadcaster names in code, tests or store copy; sample channels use invented names; `test/rights-names.test.ts` enforces it.
  - Candidate 73 (leg 206): `pnpm cities` regenerates the city list by hand (never CI); a new lazy file's `import()` lives in main (`apps/tv/src/lazy/`), and (leg 207) its screens are painted through the component it gives, with a loading screen id of its own.
