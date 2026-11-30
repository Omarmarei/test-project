# Lablo IPTV: relay leg 213 opening prompt (written by leg 212, 2026-11-30)

You are leg 213 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–211** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a, 69b, 69c (69c1 + 69c2), 69d, 69e1, 69e1w and 69e2a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 510 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 212 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g skipped.
  - **69e2b built and merged; 69e2 is done** (RELAY 69e2b's "Built in leg 212"; architecture.md "Built in step 69e2b"):
    - the player's `pauseForAlert()` / `resumeAfterAlert()` (a movie, an episode or a catch-up paused; live held by 66d; the live list's preview ended and given back through the new `previewAgain` option);
    - the prayer clock's `act` option (`PrayerActs`): one button and one message per card (`PrayerCard`: notice, paused, muted, pausedVoice, pausedNoMute), the mute's rule by `muteKind` (`none` pauses; `device` asks the screen reader for `SCREEN_READER_WAIT_MS` 500 ms and pauses while it is on), any end gives back, a hide closes the cards with the sound back and nothing played on;
    - main's `playerActs` (`apps/tv/src/prayer/prayer-acts.ts`); six strings en/ar; a card's times never break (no-break space);
    - **webOS:** `platforms/webos/appinfo.json` now declares `settings.query` with `deviceinfo.query` (the app calls `screenReader()`; ADR-012's rule, found by `tools/build/src/acg.test.ts`);
    - e2e `e2e/prayer-media.spec.ts` (media job), the preview's Pause in `e2e/prayer-alerts.spec.ts`, text-fit's longest card; mutation 61/61.
  - **PR #248, merged as `ddbc468`.** CI: 8/9 on the first run; `verify (e2e 2/2)` failed on the known text-fit flake (the resumed player's Back, en-US normal only), green after `gh run rerun --failed`.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **then 69f** (Ramadan), then 69g `[needs TV]`, then step 70 (the licence's design, 3 legs).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 69**: 69a's and 69b's blocks (core's `prayer-times.ts`, `hijri.ts`: Umm al-Qura's Isha 120 min in Ramadan; the months' names belong in the catalogs with 69f's display), 69e1's "Refined in leg 209" (leg 209's call: the Hijri adjust row is 69f's), 69e2's "Refined in leg 210" and 69e2b's "Built in leg 212", **69f** (line ~1652), 69g;
   - 68g, 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 211 and 212).
2. **docs/architecture.md** "Built in step 69b", "Built in step 69e1" through "Built in step 69e2b"; **docs/PLAN-2.md §6.8**.
3. **For 69f** (Ramadan: Iftar and Suhoor countdowns in the live header and the info bar; an option to show the Hijri date beside the clock; e2e with the clock pinned in Ramadan 1448, 2027-02): refine first against
   - `packages/core/src/hijri.ts` (`hijriFromCivil`, the table, `adjust`) and `prayer-times.ts` (`ramadan`);
   - `apps/tv/src/prayer/prayer-store.ts` (`civilDay`, `isRamadan`, `prayerDayTimes`), `prayer-clock.ts`;
   - `packages/data/src/prayer.ts` (the profile's `prayer` field: a Hijri adjust would be a new optional part; memory iptv-data-layer-test-gotchas, leg 209's touch list);
   - the live header and the info bar's clock (`watchClock`, the live screen's clock line), Settings › "Prayer times" (`settings/prayer-page.ts`, `PrayerPage.tsx`), and where the clock's text is drawn;
   - main.js is at 475.3 of 500 KB (95%): a countdown and the Hijri date in main must stay small; Hijri month names go in the catalogs (ar.js for Arabic).
   - Split 69f in two if it runs heavy (e.g. 69f1 the countdowns, 69f2 the Hijri date option and its adjust row), and say so in RELAY.
4. **Memory:** iptv-prayer-times-sources, iptv-ui-test-gotchas (legs 209–212), iptv-data-layer-test-gotchas, iptv-tv-bundle-polyfills, iptv-playwright-chromium-media, iptv-webos-acg, iptv-store-build-test-copy, iptv-relay-overlap-ci, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-text-fit-check, iptv-lg-tv-devmode, iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `37060ba` (RELAY tick 69e2b and 69e2, leg 212's row), `ddbc468` (PR #248's merge), `df951d9` (69e2b).
   - `origin/main` is `ddbc468`; `origin/relay/iptv-20261101-214120` is `df951d9` (an ancestor of `ddbc468`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. The LG has leg 200's 68d1 build; 68d2 through 69e2b on a TV are unchecked; an HLS archive (66g) is left. Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box, 68g, My teams and the city picker with the own keyboard, Home's "Coming up for you", Settings › "Prayer times" with an alert (Pause and Mute: 69g), and 69d's mute (`__LABLO_TEST__.mute(true)` answers `'device'`; always end with the TV's mute as Lablo found it).
   - Otherwise go on.
3. **Refine 69f against the code, then build it** (standard done: tests first, mutation with the hand list written first, e2e en and ar with the clock pinned in Ramadan 1448, the text-fit check for every new line at both sizes, "press these keys", sizes in the row). Write the refinement into RELAY 69f before building.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `ddbc468..HEAD` (grep the added lines for password/secret/token/key patterns, emails, private IPs; `pnpm exec vitest run test/rights-names.test.ts`);
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`). A known flake (memory iptv-ci-media-ffmpeg-apt; leg 212 saw the text-fit resumed-player Back flake again): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head**; tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).
5. **Then 69g `[needs TV]`**, then **step 70** (the licence's design, 3 legs; PLAN-2 §6.1, §4, §9).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `37060ba` (RELAY tick, leg 212's row), on `ddbc468` (PR #248's merge), on `df951d9` (69e2b), on `da5edb2` (leg 211's handover).
  - The remote branch is at `df951d9`; `origin/main` is at `ddbc468`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 212 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 212's build of 69e2b (`df951d9`'s app; the webOS manifest with both ACG groups);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media` (the generated media: `LABLO_E2E_MEDIA=1` specs run locally), `.cache/engines`;
  - `artifacts/`:
    - leg 212: `mutate69e2b.py` (57 unit + 2 e2e + 2 media, `check` mode; groups `unit`, `e2e`, `media`), `mutate69e2b-{unit,e2e,media}.log`, `build69e2b.log`, `test69e2b.log`, `lint69e2b.log`, `typecheck69e2b.log`, `textfit69e2b.log`, `e2e69e2b-*.log`; shots `artifacts/screenshots/prayer-{pause,mute}-*.png`, `text-fit/*-settings-prayer-card.png` (the longest card);
    - leg 211: `mutate69e2a.py`; leg 209: `mutate69e1.py`, `size69e.mjs`, `size69e1.mjs`; leg 208: `mutate69d*`, `babel-polys69d.ts` (the per-file core-js probe); leg 207: `mutate69c2*`; leg 206: `escape_lines.py`, `cities-review-206.txt`; leg 205: `size69b.mjs`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/`); the earlier runners (`mutate63a.py` is the base).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container left running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–212 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 212):**
  - on CI: PR #248 9/9 after one rerun (engines 10m57s, media 15m16s, e2e 9m56s and 15m27s, throttled 1m54s, web 3m13s, unit 3m18s, lint 1m34s), merged as `ddbc468`;
  - locally: `e2e/prayer-media.spec.ts` 4/4 twice (movies about 6 s each, the live hold 48 s to 2.4 min of real waiting), `e2e/prayer-alerts.spec.ts` 3/3, the text-fit walk 4/4, full `pnpm test` (414 files, 11,281 passed), `pnpm lint`, `pnpm typecheck`, `build:tv` (main.js 475.3 of 500 KB on Tizen, 459.7 on webOS; ar.js 61.5; settings.js 183.3 of 200), the per-file probe (no new core-js module), mutation 61/61; the shots looked at (the live hold's card over "Paused · 1 min behind live", the Arabic mute card, the longest Arabic card at Larger text: three lines, times unbroken).
- **Not verified:**
  - **69e2a and 69e2b on a TV** (and 68d2–69e1w): no TV answered. 69g: Pause and Mute on both TVs, Voice Guide's rule on the Samsung (`device` mute), the native read.
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`; the lab declared it before and ran).
  - The prayer times against an authority's table for 30 November 2026 (core was checked against adhan-js tables in 69a).
  - **69d on the TVs:** `tizen.tvaudiocontrol` on the 2020 Samsung, the hide/show restore, the LG's `<video>.muted` (69g).
  - **A native read** of 69e1's 37 Arabic strings, 69e2a's 14, 69e2b's six (`prayerAlert.paused`, `.muted`, `.pausedVoice` «الدليل الصوتي», `.pausedNoMute`, `.resume`, `.soundOn`), 69c2's four strings, the GeoNames credit, leg 206's names: Omar's list.
  - Leg 205's list still stands (official Umm al-Qura calendar, MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, the Samsung halves of 66g, 67e, 68g, an HLS archive on the LG, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A pinned page clock and live media don't mix:** the controller's watchdog fails a playing live stream as FROZEN when the page clock jumps more than `liveFrozenMs` (6 s) in one go; VOD has no frozen rule, so a movie can take `fastForward` jumps. The mock and the data workers keep the real clock. For a prayer alert over live, write the prayer settings into the profile (`appIdle` → `/?screen=gallery` → `writeProfile` → `page.clock.install({ time: at - 45 s })` → `goto`), with a city whose longitude puts a prayer on a whole minute just ahead of now (`solve` in `prayer-media.spec.ts`, TV zone UTC), then wait for the minute in real time.
- **A new app call to a luna-backed `Platform` method** (`screenReader`, `deviceSecret`, `speak`) needs its ACG group in `platforms/webos/appinfo.json`; `tools/build/src/acg.test.ts` catches it only in the full run, and `lab.test.ts` and `platform-files.test.ts` pin the app's groups.
- **Chromium's `Intl` time uses a plain space before AM/PM** (Node's may use U+202F): a card's time can wrap between "6:08" and «ص». The prayer card joins them with a no-break space (`String.fromCharCode(0xa0)`); e2e expectations build times the same way.
- **The mutation runner has a `media` group** (`LABLO_E2E_MEDIA=1` for `pw(..., 'playback-media')`); the e2e controls are the specs' own green runs.
- **A card on the player shows only with the stream failed, ended or stopped:** a `carded` guard beside a playing/buffering state check is redundant.
- **Don't edit sources while a local e2e runs** (the dev server serves `apps/tv/src` live): leg 212 did once (behaviour-equivalent edits; the run stayed green, but don't).
- **The text-fit resumed-player Back flake** (focus stays `player/actions/0`) came back on CI in one of four runs: `rerun --failed`.
- **A Python patch passed through a Bash heredoc** turned `\\.` into `\.` (harmless that time: Python kept the unknown escape). Write patch scripts with the Write tool when they hold backslashes.

**Leg 211, still true:**
- **A virtual list draws only its rows in view:** read text on a row out of view while the page is at its top.
- **A pinned e2e clock reaches a prayer by `page.clock.fastForward`** (installed less than `PRAYER_CHECK_MS`, an hour, before the minute); `clockTo(target)` = `fastForward(target - Date.now() in the page)`. A `page.goto` keeps the fake clock's time.
- **Arabic minutes in e2e:** 10 is «10 دقائق» (few), 15 «15 دقيقةً» (many); Latin digits.
- **A popped navigator screen can be spied on:** assign an own `update` on `nav.top` before BACK.
- **Ending a Playwright run early:** find the `pnpm exec playwright` and `cli.js test` node PIDs, `taskkill //PID <pid> //T //F`.

**Leg 210, still true:**
- **`git merge --ff-only origin/main` fails after a merge when a local commit sits on the pushed head:** `git rebase origin/main`; write shas into RELAY after the rebase.
- **Constants interpolated into `WALK_EXPRESSION`'s template must be declared above it** (TDZ); `code-walk.test.ts` builds partial `WalkState`s: a new field read in `describeState` needs a `typeof` guard.
- **The alert host's card is modal** (every key captured): a Pause or Mute card stays up for its length.
- **The clock alerts at the rounded minute**, today's and tomorrow's times only. **The length's words reuse `playerSettings.sleepFor`.**
- **The local engines self-test takes about 13 minutes.**

**Leg 209, still true:**
- **A Settings page that opens main's city picker host must bind its rows to its own screen.** No `dir="auto"` on a settings row's name. A `guides__intro` line with two times is cut at Larger text past about 70 English characters.
- **e2e with a pinned zone and day:** `test.use({ timezoneId: 'Asia/Riyadh' })`, onboard, then `page.clock.install({ time })` and `page.goto(...)`.
- **`Navigator.Screen.zone(id)` returns `ZoneSpec`:** read `.count` with a cast. **A new Settings row moves these pins:** `guides-state.test.ts`, `parental-view.test.ts`. **The text-fit walk loops over `SETTINGS_ITEMS`.**
- **Mutation runner `check` mode** counts each pattern once before a run.

**Leg 208, still true:**
- **Chain dependent steps with `&&`.** **`await controller.stop()` hangs under `FakeClock`.** **A written-but-never-read private field passes lint and typecheck.**
- **`FakeVideo.muted` is a plain field;** `FakeEngine` logs `muted <bool>`.
- **The per-file core-js probe:** `pnpm exec tsx artifacts/babel-polys69d.ts <files>` (to compare an old version, copy it into the same folder under another name, probe, delete it).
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
- **CI scope:** an `apps/tv/src/player`, `apps/tv/src/prayer` (since leg 212) or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` or `packages/core` change runs all 9; `pnpm-lock.yaml` runs all 9.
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
- **Budgets now:** Tizen main.js 475.3 of 500 KB (webOS 459.7); settings.js 183.3 of 200; ar.js 61.5; cities.js 114.0; workers: query 116.7, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its loader in main, a loading screen with its own id. Never set ms budgets from this PC.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:** one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file 2>&1; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`. CI has 9 checks, about 15 min (media 15m16s since the prayer media spec). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back. `gh run rerun <run> --failed` once the run is done (repo public). A failure in every locale of one spec is not a flake.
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
- **Leg 212's calls (reversible, none blocking):** a preview counts as playing for Pause (it ends, the card says "Paused until …", the list previews again at the end; the refinement had a notice card); a hide closes notice cards too; Mute needs a stream that sounds and isn't muted already, else a notice; the webOS app declares `settings.query` (ADR-012's rule, though LG's `stream` mute never asks the reader today).
- **Leg 211's calls:** a prayer whose alert is taken off and put back within its length alerts again; the text-fit walk checks the prayer card through the test hook in main's catalog words.
- **Leg 210's calls:** the 69e2 split; the card modal for the alert's whole length; one button per kind; lengths 5, 10, 15, 20, 30 min (10 default), a notice's card 10 min; a new city keeps the alerts; the clock covers today and tomorrow.
- **Leg 209's calls:** the maths in main; the profile's `prayer` shape; a new city brings its country's method and drops the minutes; Asr standard for every country; times in the TV's zone even for a far city; **the Hijri adjust row in 69f**; "Far north" offers all three rules with `middle` default; the method names shown short.
- **Legs 199–208's calls:** as listed in RELAY's rows.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js, now at 95%).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake.

## Checks for Omar
1. **Jerusalem (decision above):** answer 1, 2 or 3.
2. **69e2b, press these keys** (`pnpm mock:media` once, `pnpm mock` with the media, `pnpm dev`, the mock's source added): Settings › "Prayer times" → Makkah → a prayer's page → "Alert" RIGHT twice: Pause, "For" 5 minutes; "Move the time" until the prayer is a minute or two away; Back to the live list; Movies → a film → Play. At the minute: the card "Paused until …" over the paused film; OK ("Resume now") plays it on. Again with Mute: the film plays on silent under "Sound off until …"; OK ("Sound on") brings the sound back. Again with Pause on channel 1 (catch-up): held at the minute; "Resume now" plays from the pause minute, "1 min behind live" on the bar. On the list with a channel previewing: the preview ends under the card and comes back after it. `?locale=ar-SA`: the same in Arabic. Without waiting: `LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/prayer-media.spec.ts --project=playback-media`, then `artifacts/screenshots/prayer-{pause,mute}-*.png`.
3. **69e2a, press these keys:** as in RELAY 69e2a's "Built in leg 211" (Notice on a prayer's page; the card at its minute; OK closes it).
4. **69e1w (nothing to press):** `artifacts/engines/onboarding-chrome68-tizen-ar-cities.png` and `-prayer.png`.
5. **69e1, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" → "Choose your city" → OK → type `mecca` → OK → OK on Makkah: ten rows, Umm al-Qura, today's six times; OK on Isha → RIGHT three times: "3 min later"; Back; the Method row, RIGHT: Muslim World League. `?locale=ar-SA`: the same in Arabic.
6. **Native read (Arabic):** 69e1's strings, 69e2a's 14 and 69e2b's six in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`): especially «حساب العصر» / «الجمهور» / «الحنفي», «خطوط العرض العليا», «سُبع الليل», «زاوية الشفق», «اضبطه على وقت مسجدك المحلي», «التنبيه», «إشعار», «إيقاف مؤقت», «كتم الصوت», «المدة», «حان وقت الصلاة: … في …», «متوقف مؤقتًا حتى …», «الصوت مكتوم حتى …», «… لأن كتم الصوت سيُسكت الدليل الصوتي أيضًا» (is «الدليل الصوتي» Samsung's Arabic name for Voice Guide?), «… لأن هذا التلفاز لا يستطيع كتم صوت التطبيق وحده», «استئناف الآن», «تشغيل الصوت».
7. **69d, press these keys** (`pnpm dev`, the console): play a channel; `__LABLO_TEST__.mute(true)` answers `"stream"` and the sound stops; CH+/CH− zap silently; Back: the preview is silent; `__LABLO_TEST__.mute(false)` brings the sound back.
8. **69c2's picker** (`__LABLO_TEST__.openCityPicker().then(console.log)`; `springfield` → five rows with states; `مكة` → Makkah; About's GeoNames line), and the **native read** of 69c2's four strings, the credit and leg 206's names.
9. **69a–69c1 and 68f (no screen):** `pnpm exec vitest run packages/core/src/prayer-times.test.ts packages/core/src/hijri.test.ts apps/tv/src/cities test/rights-names.test.ts` pass.
10. **Earlier "press these keys"** for 68e2 back to 66c: as in leg 205's list (RELAY rows 184–205).
11. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
12. **On the real TVs:** 69e2b's Pause and Mute and 69d's mute on the Samsung and the LG (69g); the Samsung halves of 66g, 67e, 68g; 68d2–69e2b and the picker on a TV; an HLS archive on the LG; the LG's 2 h soak; the Samsung's 39s7 inflow rule, step 21's zaps and soak, step 58's Larger text; Audio Guidance (step 86).
13. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`; the Arabic texts' native read (RELAY rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1, 68e1, 68e2, 69c1, 69c2, 69e1, 69e2a, 69e2b). **LG's ACG:** the app's manifest now lists `settings.query` beside `deviceinfo.query` (the Seller Lounge sees both).
14. **Release:** `pnpm release:check --no-build`.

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
