# Lablo IPTV: relay leg 205 opening prompt (written by leg 204, 2026-11-30)

You are leg 205 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–203** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 450 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 204 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). No TV check was run.
  - **Step 69a built and merged** (RELAY "Built in leg 204" under 69a; architecture.md "Built in step 69a"). **69a is ticked.**
    - `packages/core/src/prayer-times.ts` (pure ES2019, `Math` only; exported from core, tree-shaken until 69e): `prayerTimes(day, place, options)` → `{ fajr, sunrise, dhuhr, asr, maghrib, isha }` as UTC epoch ms, never rounded, or `null` (latitude not inside ±90°, longitude past ±180°, a polar day or night, a NaN adjust). Also `PRAYERS`, `PRAYER_METHODS`, `SUNRISE_ANGLE` (0.833), `julianDay`, `sunPosition`, and the types `Prayer`, `PrayerMethod`, `PrayerMethodRule`, `IshaRule`, `AsrSchool` (`'shafii' | 'hanafi'`), `HighLatitudeRule` (`'middle' | 'seventh' | 'angle'`), `CivilDay`, `PrayerPlace`, `PrayerOptions`, `PrayerTimes`, `SunPosition`.
    - Methods: `ummAlQura` (18.5°, Isha 90 min, 120 with `ramadan: true`), `mwl`, `isna`, `egypt`, `karachi` (each Dhuhr +1), `dubai` (18.2/18.2, sunrise −3, Dhuhr/Asr/Maghrib +3), `kuwait` (18/17.5), `qatar` (18°, Isha 90). Options: `asr` (default Shafi'i), `highLatitude` (default `middle`), `adjust` (minutes per prayer on top of the method's), `ramadan`.
    - **Asr's noon shadow uses the declination at Dhuhr** (the definition; adhan-js uses 0h UT's: up to 1.9 min apart at Oslo).
    - Tests (47, `packages/core/src/prayer-times.test.ts`): adhan-js's published Makkah/Dubai/Kuwait City/Doha tables copied unchanged into `packages/core/test/prayer/` (README with the MIT notice), adhan-js 4.4.6's own output for MWL/ISNA/Egypt/Karachi (`adhan-js-computed.json`), definitions, hand cases, fast-check. The Chromium 68 build fixture (`tools/build/test/fixtures/core-parsers.ts`) runs two days.
    - **PR #240, merged as `b0c6491`** (green on the first run, 9/9 with media). Mutation 64/64 (`artifacts/mutate69a-list.md`). `pnpm test` 10,714 passed (399 files). Sizes unchanged.
  - **Step 69b refined while CI ran** (RELAY "Refined in leg 204" under 69b). Not built.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **then step 69b, "The Hijri date"** (refined; build it). Then 69c (the cities).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 69**: its "Refine first against" list, **69a's "Built in leg 204"** (the API 69e will call), **69b with "Refined in leg 204"**, and 69c–69g for what comes after;
   - 68g, 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 203 and 204).
2. **docs/PLAN-2.md §6.8** (Ramadan and prayer pack).
3. **docs/adr/ADR-011** (our own formats, Western digits in Arabic) and `packages/ui/src/i18n/format.ts`.
4. **For 69b:**
   - Node's ICU: `new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(ms)` (parts `year`/`relatedYear`, `month`, `day`). Its table runs to 30 Dhu al-Hijja 1500 (2077-11-16).
   - Van Gent's principal days (1 Ramadan, Eid al-Fitr, Eid al-Adha for 1420–1450 AH): `https://webspace.science.uu.nl/~gent0113/islam/ummalqura_principal.htm` (use the web-fetch agent; the site's index pages are framesets). 1447: Ramadan 2026-02-18, Fitr 2026-03-20, Adha 2026-05-27; 1448: Ramadan 2027-02-08, Fitr 2027-03-09, Adha 2027-05-16 (both match ICU).
   - `packages/core/src/prayer-times.ts`'s `CivilDay` (reuse it for the civil side).
5. **Memory:** iptv-prayer-times-sources (new), iptv-parser-test-patterns (leg 84: version-dependent Node oracles, behaviour gate; leg 204's shared-oracle line), mutation-script-windows, iptv-tv-bundle-polyfills, iptv-rights-names-rule, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-tv-autonomous-muted, iptv-lg-tv-devmode, iptv-relay-overlap-ci, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `08d0d6b` (RELAY tick 69a, 69b refined, leg 204's row), `b0c6491` (PR #240's merge), `8dab714` (69a).
   - `origin/main` is `b0c6491`; `origin/relay/iptv-20261101-214120` is `8dab714` (the docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. On the LG only an HLS archive (66g) is left; 68d2/68e1/68e2 on a TV are unchecked (the LG has leg 200's 68d1 build). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box on AVPlay, 68g (`__LABLO_TEST__.scanGuides('news')` with a large guide; a reminder's alert over AVPlay), My teams with the own keyboard, Home's "Coming up for you".
   - Otherwise go on.
3. **Step 69b (build).**
   - Follow "Refined in leg 204" under 69b: `packages/core/src/hijri.ts` (pure ES2019, no `Intl`), a 1440–1500 AH month-bit table (3 hex characters a year, bit per month: 30 days or 29) plus the day number of 1 Muharram 1440, generated once from Node 24's ICU by a script quoted in the test's comment; `hijriFromCivil(day, adjust)`, `civilFromHijri(hijri, adjust)`, `hijriMonthLength(year, month)`, `HIJRI_FIRST_YEAR`/`HIJRI_LAST_YEAR`; `adjust` −1/0/+1 (the Hijri date of civil day D with adjust a is the table's date of D + a); `null` outside the table. Export from `packages/core/src/index.ts`. Month names stay out of core (69f's catalogs).
   - Tests first: van Gent's principal days 1440–1450 as pinned literals (always run); the table's ends; adjust across a month and a year end; every day of 1440–1500 against Node's ICU **only under a behaviour gate** (a sentinel day's answer matches); fast-check round trip, months of 29/30, years of 354/355. Add a line to the Chromium 68 build fixture.
   - Mutation with the list written first (base runner `artifacts/mutate63a.py`; copy `artifacts/mutate69a.py`'s shape). Check each pattern counts 1 before the run.
   - If 69b finishes early and the leg is light, refine 69c (GeoNames cities, a lazy file: read GeoNames' licence and dump format, and the lazy-file rules: `APP_LAZY`, loader, budget line) but don't build it in the same leg.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `b0c6491..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep `✘`) and the trace (`gh run download <run> --name playwright-report-N`). For a known flake (memory iptv-ci-media-ffmpeg-apt): public again, then `gh run rerun <run> --failed`. For a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick 69b, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).
5. **After 69b:** 69c (cities, a lazy file), 69d (mute on the engines), 69e (prayer settings and alerts), 69f (Ramadan), 69g `[needs TV]`.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `08d0d6b` (RELAY tick), on `b0c6491` (PR #240's merge), on `8dab714` (69a), on `bf3b8b2` (leg 203's handover).
  - The remote branch is at `8dab714`; `origin/main` is at `b0c6491`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 204 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 204's build (same sizes as 68e2's; the LG still has leg 200's 68d1 build installed);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - leg 204: `mutate69a.py`, `mutate69a-list.md` (with its results), `mutate69a-unit.log`, `lint69a.log`, `typecheck69a.log`, `test69a.log`, `build69a.log`;
    - leg 203's `mutate68f*`, leg 202's `mutate68e2*`, leg 201's `mutate68e1*`, leg 200's `mutate68d2*`, the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/` with mute.js, heap.mjs…);
    - screenshots from legs 200–202; the earlier runners (`mutate63a.py` is the base), `size68d1.mjs`, older files (`67b-ui.patch`, `67b2-draft/`: delete whenever).
- **The adhan-js scratch copies** (sources, vectors, npm package, the generator `gen-adhan.mjs`) were in the job's tmp folder (`C:/Users/Omarm/.claude/jobs/d4010b77/tmp/`), which goes when the job is deleted. Regenerate with the recipe in memory iptv-prayer-times-sources if needed.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–204 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 204):**
  - on CI: PR #240's first run green (9/9: engines 9m36s, media 14m51s, e2e 11m17s and 12m4s, throttled 2m22s, lint 1m39s, unit 2m38s, web 3m12s), merged;
  - locally: lint (whole repo), typecheck (root and packages); `pnpm test` 10,714 passed (399 files); mutation 64/64; `build:tv` (sizes unchanged: main.js Tizen 458.1, webOS 444.4; settings.js 172.7; ar.js 56.8); the names scan clean with the new files tracked; the Chromium 68 bundle fixture matches Node for two prayer days.
  - 69a's accuracy: within the published Makkah/Doha tables by 0.5 min, Dubai 1.2 (variance 1), Kuwait 1.6 (variance 2); within 0.2 min of adhan-js except Asr (≤ 1.9 min, the declination convention).
- **Not verified:**
  - **Primary authorities' own tables for MWL, ISNA, Egypt, Karachi** (only another implementation's output); the official Umm al-Qura site (it renders by script).
  - **The engines' bidi probe with leg 203's string** ran only in CI's engines job (green), not locally.
  - **The shelf's "Today" form in a text-fit look** (68e2): CI ran at another hour and passed.
  - **Main's `onGuides`/`onCatalog` runs** of "Remind me of all" (68e1): no e2e makes a refresh swap a guide in.
  - **68d2, 68e1 and 68e2 on a TV** (desktop e2e only).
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
- **adhan-js has only 8 published tables** (no MWL, ISNA, Egypt, Karachi); the cross-check for those is adhan-js's own output (memory iptv-prayer-times-sources has the recipe).
- **A test that reads expected values from the table under test is a shared oracle:** pin the values as literals (Dubai's 18.2° → 18° survived until then).
- **A range guard needs an input where the maths would otherwise succeed:** latitudes 95° and 120° already give NaN; only 160° showed a dropped latitude check.
- **The `seventh` rule caps Fajr even at Makkah** (Egypt's 19.5° in June): don't write tests that expect the rules to leave low latitudes alone under `seventh`.
- **−70° on 21 December is a polar day** (southern summer): null, like 70° N.
- **A bash-heredoc python patch for two files can half-apply:** it wrote `index.ts`, then failed its assert on a `\\n` pattern for the second file. Check `git status`; use Edit for lines with a backslash.
- **Node's ICU has `islamic-umalqura`** and agrees with van Gent's Ramadan dates (69b's oracle, under a gate).
- **`resolveJsonModule` is on:** core tests import JSON vectors directly (`import x from '../test/prayer/x.json'`); no `fs` needed.

**Leg 203, still true:**
- **No team, league or broadcaster names anywhere the scan reads** (memory iptv-rights-names-rule). New sample channels use invented names (LBO, ORB, Falcon Sports, Al Sahel / الواحة, Ski News, Cedar, Summit+, Pulse, Harbor Sports). Words left out on purpose: الهلال (the crescent: step 69 will use it), الجزيرة alone, شاهد, العربية, city names (step 69c), "Serie A", Netflix/YouTube. Add a name to the list when one comes up.
- **The names scan reads `git ls-files`:** a new file is checked only once tracked (rerun it after the commit).
- **NFKD splits Arabic أ إ آ into ا plus U+0653–U+0655:** a tashkeel removal range must reach U+065F.
- **Pinned M3U key vectors:** when inputs must change, first check the hash still gives the old vectors for the old inputs.
- **The Write tool turns `\uXXXX` escapes into raw characters:** restore escapes with a python script that builds them from `chr(92)`; the Edit tool keeps them as typed.
- **`manualTimers` in `reminder-clock.test.ts` has a runaway guard;** other tests' manual timers don't.
- **Don't pass `-c core.hooksPath=…` to git.**

**Leg 202, still true:**
- **The text-fit walk fails at XX:59** in its guide step: rerun after the hour.
- **A vitest mutant "killed" with every test passing** died by an unhandled error: read the runner's tail.
- **Mutation patterns can match a sibling function:** check every pattern counts 1 before the run (leg 204's one-liner: load the runner and count).
- **Home's `close()` keeps `status` and `dispose()` keeps `screen`:** an async answer's guards must check both.
- **`signal.subscribe` (@preact/signals-core 1.14.5) runs its callback untracked.**
- **The tile caption at Larger text is 232 px wide.**
- **e2e "Today" checks compute the local day in node.**
- **`pnpm build:tv` segfaulted once** (exit 139): a rerun passed.

**Leg 201, still true:**
- **My teams' text page rows:** row 0 the switch, row 1 "Stop following", matches from row 2.
- **A text-fit look that stores reminders must take them out after the look.**
- **A new `__LABLO_TEST__` member goes in three places:** `apps/tv/src/test-hook.ts`, `apps/tv/src/env.d.ts`, `e2e/lablo-test.d.ts`.
- **A reminder removed ahead of its alert minute leaves a `reminderSkips` entry.**
- **`async` costs nothing extra in main.js.**

**Leg 200, still true:**
- **Run vitest from the repo root** (`pnpm exec vitest run apps/tv/src/...`).
- **settings.js can import main-side modules** at no settings.js cost; **main must never import a settings.js module.**
- **A dialog over a screen with a VirtualList:** draw the list on the screen's own `Screen`.
- **`toHaveBeenCalledWith(x)` fails for a call `(x, undefined)`.**
- **The LG (memory iptv-lg-tv-devmode):** `pnpm tv keys --webos` lacks RW/FF (use `artifacts/lg-drive.ts keys RW`); a hidden bar eats the first key; put Fit and English back after checks.
- **The RELAY CONTEXT CHECK fires at about 450k.**

**Leg 199 and older, still true:**
- **A new Settings page touches many places** (settings-state.ts and SettingsScreen.tsx; pins in `guides-state.test.ts`, `parental-view.test.ts`, the two fakes, `unmatched-screen.test.ts`).
- **An i18n line with `{channel}` isolates the name with bidi marks.**
- **A JSX view costs:** measure a module with `artifacts/size68d1.mjs`.
- **Settings has 15 rows** ("My teams" row 5, "Reminders" row 4). **Settings › Player has 10 rows** ("Accessibility" row 9).
- **A guide deleted and stored again restarts at generation 1:** cache on the generation **and** `EpgMeta.updatedAt`.
- **`normalize.ts` and core's `search.ts` have typed arrays:** keep them in workers.
- **The mock's `lablo.test1` feeds two live channels** (101 and 112). Channel 109 (adult) has no guide; 108 (radio) has no logo. The mock's guide serves `epg_future_days: 3` unless a test sets `app.mockState.fixture.server.epgFutureDays`.
- **An empty list zone's focus path is `<screen>/<zone>/-1`.**
- **The Arabic catalog test needs an Arabic letter in every Arabic string.**
- **Settings' intro line is one line** (about 97 English characters at Larger text). **The wide dialog's buttons wrap** (about 1,104 px).
- **A redundant guard can't die in mutation:** remove it before the run.
- **A new optional profile field touches:** its module; `profile.ts`; `source-removal.ts`; `index.ts` and `client.ts`; `check-backup`'s `KEPT_MARKERS`.
- **A fast e2e kill can be real, or a flake:** always do the unmutated control run. Never run mutation while a local e2e runs; wait for the runner's `DONE` line.
- **A preview starts 600 ms after any rest on the live list.** The synthetic live stream opens for about 44 s before it fails.
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **A test that names a constant the code doesn't export yet can hang vitest:** add stubs first. A hung vitest: `taskkill /PID <pid> /T /F`.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` or `packages/core` change runs all 9; a new package under `packages/` fails `test/ci-changes.test.ts` until listed; a `.github/` change runs every job.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e or a mutation run is going.
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), core's `search.ts` and `normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; CSS `min()`/`max()`.
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `async`/`await`, `Object.values`/`entries`/`keys`, `padStart`, `.sort(`, `.filter(`, `.some(`, `indexOf`, optional chaining, `??`, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, CSS `calc()`, `Number.isSafeInteger`, `Math` functions.
  - Write ES2019, with UI text from the catalogs.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs.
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
  - Tizen main.js 458.1 of 500 KB (webOS 444.4);
  - settings.js 172.7 of 200;
  - ar.js 56.8 of 200;
  - workers: query 113.9, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its own loader, loading screen and budget line. e2e can't import a module that imports CSS. Never set ms budgets from this PC.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done` (start only one: leg 204 started a second by mistake and had to stop it);
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–17 min (media is last when it runs). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`; write patch scripts with the Write tool (heredocs break on quotes, backslashes and `\'`). No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`. No `prettier` binary in the repo (lint is eslint). This shell's `date` prints "EST" but shows local wall time. A foreground Bash call over 10 minutes moves to the background by itself.
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless.
- **Downloads** (vectors, npm packages for a cross-check) go in the job's tmp folder, each in its own empty directory; run Python on them with `-I`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value. **No team, league or broadcaster names** (the names test enforces it). Third-party data needs its licence notice beside it (as `packages/core/test/prayer/README.md` does for adhan-js).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e and 68g are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Leg 204's calls (reversible, none blocking):**
  - Asr's noon shadow from the declination at Dhuhr (the definition), not adhan-js's 0h UT;
  - the high-latitude night runs to the next day's sunrise (adhan-js's choice; praytimes.org uses 24 h minus the day);
  - `null` for a polar day or night (no nearest-city fallback: the cities stay below 65°);
  - Ramadan's 120 minutes only for Umm al-Qura (Qatar has no published Ramadan rule);
  - 69b: the Hijri table from Node's ICU (agreeing with van Gent), 1440–1500 AH, adjust −1/0/+1, month names in the catalogs.
- **Leg 203's calls:** the names list's scope and left-out words; the invented sample names; "low-memory TVs scan fewer days" is the tier's stored window; **69a: "Gulf" replaced by Kuwait and Qatar**; Umm al-Qura's Isha +120 in Ramadan as an option; times never rounded in core.
- **Leg 202's calls:** "Coming up for you" lists the reminders only; Home's first shelf, hidden with none; "Today" or the short weekday (no "Tomorrow"); the channel's name at the top without a logo; OK opens the guide's details over Home.
- **Leg 201's calls:** "Remind me of all" is row 0 of a text's page; off stops the adds and the added reminders stay; a reminder taken out ahead of its alert is never auto-added again; matches on air or within their alert minute are never auto-added.
- **Leg 200's calls:** the details over My teams reuse the guide's dialog under their own id; no "Guide channel" there; on air "Watch live" first, "Start over" only with the archive.
- **Leg 199's calls:** "My teams" is a Settings row after "Reminders" ("My teams" / "فرقي"); texts in the order added, equal ignoring case, 40 code units; "Stop following" asks nothing.
- **Legs 190–198's calls:** as listed in RELAY's rows.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **settings.js headroom:** about 27 KB left. **main.js headroom:** about 42 KB (69's prayer maths and Hijri table may land in main or in the extras worker: 69e decides).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s), **Start over's live edge** (2 minutes): constants; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap.

## Checks for Omar
1. **69a (no screen):** `pnpm exec vitest run packages/core/src/prayer-times.test.ts` passes (47). In a Node prompt: `prayerTimes({ year: 2026, month: 12, day: 1 }, { latitude: 21.4225, longitude: 39.8262 }, { method: 'ummAlQura' })` and compare with the official Umm al-Qura times for Makkah (within a minute, after rounding to your zone).
2. **69a's calls:** "Gulf" is Kuwait (18°/17.5°) and Qatar (18°, Isha 90 min); say so if you meant a specific authority's table. Umm al-Qura's Isha is 120 minutes in Ramadan (praytimes.org; adhan-js keeps 90).
3. **68f (no screen):** `pnpm exec vitest run test/rights-names.test.ts` passes; skim the list at the top of `test/rights-names.test.ts` and its "left out on purpose" comment.
4. **Press these keys for 68e2** (`pnpm mock` and `pnpm dev`): two reminders set in the guide; UP, RIGHT to "Home", OK: "Coming up for you" first, soonest first, "Today 9:30 PM" (or "Wed 9:30 PM"); OK on one: its details over Home, "Reminder set" focused; OK, Back: the tile is gone; "Watch the channel" plays over Home, Back returns. `?locale=ar-SA`: mirrored («برامج قادمة لك», «اليوم»). Larger text: the tiles fit.
5. **68e1:** Settings › My teams › "clock" › row 0 "Remind me of all" Off → On; Settings › "Reminders" lists the matches; one removed stays out after a reload; Off keeps them.
6. **68d2 / 68d1:** My teams › "clock": OK on a match to come, on a match on air ("Start over" on "Lablo Test 1 SMPTE"); the page by day; "CLOCK" adds no second row; Arabic "نشرة".
7. **68c (no screen):** in `pnpm dev`, the console: `__LABLO_TEST__.guideMatches('clock').then(console.log)`; `__LABLO_TEST__.remindFollows()` resolves `true`.
8. **68b2 / 68b1:** two reminders set in the guide, then Settings › "Reminders": two rows in time order; a programme starting within a few minutes: a minute before, the card "Starting in 1 minute" with "Watch" and "Dismiss".
9. **67d2, 67d1, 67c2, 67c1, 67b2, 66f–66c:** as in RELAY's rows 184–194.
10. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
11. **On the real TVs:** the Samsung halves of 66g, 67e and 68g; 68d2, 68e1 and 68e2 on a TV; an HLS archive on the LG. A leg does these when a TV answers by itself.
12. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons. **Audio Guidance** on an LG that offers it (step 86).
13. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: the lists in RELAY's rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1, 68e1 and 68e2 («برامج قادمة لك»; "فرقي" may want another title).
14. **Release:** `pnpm release:check --no-build`.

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
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry (step 86's list already does). The speed test downloads up to 25 MB per check: worth a line in the help text. **New (69a):** About will need the adhan-js MIT notice only if its data ships; today it is test data only (no notice needed in the app). GeoNames (69c) is CC BY 4.0 and must be credited in About.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-two CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
  - Candidate 72 (leg 203): no team, league or broadcaster names in code, tests or store copy; sample channels use invented names; `test/rights-names.test.ts` enforces it.
