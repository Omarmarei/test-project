# Lablo IPTV: relay leg 211 opening prompt (written by leg 210, 2026-11-30)

You are leg 211 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–209** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a, 69b, 69c (69c1 + 69c2), 69d, 69e1. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 500 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 210 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g skipped.
  - **69e1w built and merged** (RELAY 69e1w's "Built in leg 210"; architecture.md "Built in step 69e1w"): the Chromium 68 engines walk goes from the settings' first row DOWN ×6 to "Prayer times", OK (one row), OK (cities.js, the picker), OK (DOM focus in `city-field`), types `mecca` / «مكة» as CDP char events, OK (results 0), OK on Makkah (the page's ten rows, city `data-value` 104515), Back, Back. **PR #246, merged as `35ff4f8`** (7/7 green on the first run). **69e1w is ticked.**
  - **69e2 refined and split** (RELAY "Refined in leg 210" under 69e2): **69e2a** the setting, the clock and Notice; **69e2b** Pause and Mute. Read the whole block before building.
  - **69e2a part 1 built, committed, NOT pushed** (`4e58e11`; RELAY 69e2a's "Part 1 built in leg 210"; architecture.md "Built in step 69e2a"):
    - **Data:** `PrayerDoc.alerts?: Partial<Record<AlertedPrayer, PrayerAlert>>` in `packages/data/src/prayer.ts`; `PrayerAlert` `{ kind: 'notice' | 'pause' | 'mute'; minutes? }`; `ALERTED_PRAYERS` (no Sunrise), `PRAYER_ALERT_KINDS`, `PRAYER_ALERT_MINUTES` [5, 10, 15, 20, 30], `PRAYER_ALERT_DEFAULT` 10 (stored as none; a notice keeps none); `prayerOf` (`alertsOf`) and `samePrayer` extended; exported from `index.ts` and `client.ts`.
    - **Page (settings.js):** `prayer-page.ts`: `PrayerTimeRow` `'move' | 'alert' | 'for'`, `prayerTimeRows(name, alert)` (Sunrise `['move']`; "For" only for a pause or a mute), `ALERT_CHOICES` (`off` first), the page's `timeRows` signal; the prayer screen's zone follows it (`unfollowTime`; its BACK now pops by hand and stops following); a new city keeps `alerts`. `PrayerPage.tsx`: `timeRow()` draws `prayer-move`, `prayer-alert` (`data-value` off/notice/pause/mute), `prayer-for` (`data-value` minutes); the six rows' line ends with `ALERT_JOIN` (" · ") and "Notice" / "Pause 10 minutes" (the length's words are `playerSettings.sleepFor`'s).
    - **Main:** `apps/tv/src/prayer/prayer-clock.ts` (`createPrayerClock`, `prayerAlertId` `prayer:<name>:<y>-<m>-<d>`, `prayerWords`, `PRAYER_CHECK_MS` 1 h, `PRAYER_ALERT_ACTIONS` `['dismiss']`): today's and tomorrow's times, the card at the rounded minute, priority high, `until` = minute + the alert's length (a notice 10 min), late is now within it, once per prayer and day, none while hidden, a prayer whose alert is taken off closes its card. Wired in main.tsx right after `createReminderClock(...).start()`.
    - **Strings:** 14 (en, ar): `prayer.alert`, `prayer.alert.{off,notice,pause,mute}`, `prayer.alertHint.{off,notice,pause,mute}` (the notice's hint has `{n}`, no plural), `prayer.for`, `prayer.forHint.{pause,mute}`, `prayerAlert.notice` ("Prayer time: {time} in {city}"), `prayerAlert.ok`.
    - **Tests:** first against stubs (data 5 failing, page 8, clock 9); `vitest run packages/data apps/tv/src/settings apps/tv/src/prayer apps/tv/src/i18n test/rights-names.test.ts`: 5,279 passed; lint, typecheck (apps/tv, packages/data) clean. **Not run yet:** the full `pnpm test`, `build:tv`, e2e, the text-fit walk, mutation.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **then finish 69e2a** (below), then 69e2b (Pause and Mute), 69f (Ramadan), 69g `[needs TV]`.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 69**: **69e2's "Refined in leg 210"** (the whole block: the modal card, buttons, words, lengths, the profile, the page, the clock, Pause/Mute for 69e2b, the end, e2e), **69e2a's "Part 1 built in leg 210" and "Left for 69e2a"**, 69e2b, 69f, 69g; 69e1's "Built in leg 209" for the page;
   - 68g, 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 209 and 210).
2. **docs/architecture.md** "Built in step 69e1" through "Built in step 69e2a"; **docs/PLAN-2.md §6.8**.
3. **For 69e2a's e2e:** `e2e/prayer-settings.spec.ts` (the pinned zone and clock: `test.use({ timezoneId: 'Asia/Riyadh' })`, onboard, then `page.clock.install({ time })` and `page.goto`; the city by the picker; `storedPrayer`), `e2e/alerts.ts` (`expectShown`, `expectAnswer`, `pushAlert`), `e2e/text-fit.spec.ts` (the alert look, the prayer page block `if (item === 'prayer')`), `e2e/settings-rows.ts`.
4. **For 69e2b:** `apps/tv/src/player/player-state.ts` (`Player` interface ~line 464, `pauseLive` ~1312, `resumeHeld`, `release`, `togglePause`, `held`, `holding`), main.tsx's `watchedPlayer` and the test hook's `setMuted` (~line 400), `packages/player/src/controller.ts` `setMuted`/`muted`/`muteKind` (~661), `platform-api`'s `screenReader()` (`ScreenReaderState.on: boolean | null`).
5. **Memory:** iptv-prayer-times-sources, iptv-ui-test-gotchas (legs 209–210), iptv-data-layer-test-gotchas, iptv-tv-bundle-polyfills, iptv-store-build-test-copy, iptv-old-engine-walk (leg 210 entry), iptv-relay-overlap-ci (leg 210 rebase), use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-text-fit-check, iptv-lg-tv-devmode, iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, then `537127a` (RELAY tick 69e1w), `15aa9ae` (architecture docs), `4e58e11` (69e2a part 1), `35ff4f8` (PR #246's merge).
   - `origin/main` is `35ff4f8`; `origin/relay/iptv-20261101-214120` is `056b18d` (an ancestor of `35ff4f8`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. The LG has leg 200's 68d1 build; 68d2 through 69e2a on a TV are unchecked; an HLS archive (66g) is left. Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box, 68g, My teams and the city picker with the own keyboard, Home's "Coming up for you", Settings › "Prayer times", and 69d's mute (`__LABLO_TEST__.mute(true)` answers `'device'`; always end with the TV's mute as Lablo found it).
   - Otherwise go on.
3. **Finish 69e2a** (RELAY "Left for 69e2a"):
   - **e2e** `e2e/prayer-alerts.spec.ts`, en and ar: Riyadh zone, the clock installed a minute or two before Dhuhr on 30 November 2026 (core's `prayerTimes` for Makkah gives the minute; round it as the clock does), the city through the page (or the picker as `prayer-settings.spec.ts` does), Dhuhr's page: DOWN to "Alert", RIGHT → Notice (`prayer-alert` `data-value` notice; no `prayer-for`), RIGHT → Pause (`prayer-for` appears, "10 minutes"), back to Notice; Back: Dhuhr's row's line ends " · Notice"; then run the clock on (`page.clock.runFor` / `fastForward`) past the minute: the card (title "Dhuhr" / «الظهر», the message with the time and the city, one button), OK closes it; a reload past the length: no card. Check `storedPrayer` holds `alerts: { dhuhr: { kind: 'notice' } }`.
   - **Text-fit:** the prayer's page with "Alert" and "For" at both sizes (the walk's `if (item === 'prayer')` block), and the card (as the reminder's alert look; a long city label like the Montreal one).
   - `pnpm build:tv`: main.js (was 469.2 of 500), settings.js (was 180.9 of 200); the per-file polyfill probe on `prayer-clock.ts`, `prayer-page.ts`, `PrayerPage.tsx` (`pnpm exec tsx artifacts/babel-polys69d.ts <files>`).
   - The full `pnpm test`; mutation (base `artifacts/mutate69e1.py`, its `check` mode first: `alertsOf`'s checks, `samePrayer`'s alert loop, `prayerTimeRows`, `changeAlert`/`changeLength`, `alerted`/`lasting`, `timeRow`'s values, `alertLine`, the clock's `arm`/`changed`/`fire`/`lengthOf`, main's wiring by e2e); "press these keys"; RELAY "Built in leg 211"; architecture.md's 69e2a section (drop "part 1").
   - Then CI and merge (step 5).
4. **69e2b** as refined (a new leg if this one is heavy): `Player.pauseForAlert()`/`resumeAfterAlert()`, the mute through main's `setMuted` and `muteKind`, the Voice Guide rule, the card's words ("Paused until…", "Sound off until…", the fallback), buttons `resume` / `soundOn`, the end at hide; e2e with a movie, a live channel with catch-up, a mute.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `35ff4f8..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher (a `packages/data` change runs all 9 jobs);
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`) and the trace. A known flake (memory iptv-ci-media-ffmpeg-apt): public again, then `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head** (leg 210); tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `537127a` (RELAY tick 69e1w, leg 210's row), on `15aa9ae` (architecture "Built in step 69e1w" and "69e2a"), on `4e58e11` (69e2a part 1, rebased from `1e84262`), on `35ff4f8` (PR #246's merge), on `056b18d` (RELAY refine 69e2), on `9c00bb4` (69e1w).
  - The remote branch is at `056b18d`; `origin/main` is at `35ff4f8`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 210 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 210's build of `056b18d`'s app (no 69e2a in it: rebuild before e2e or sizes);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - leg 210: `build69e1w.log`, `engines69e1w.log` (the local self-test), `artifacts/engines/onboarding-chrome68-*-{cities,prayer}.png`;
    - leg 209: `mutate69e1.py` (with a `check` mode), `mutate69e1-list.md`, `size69e.mjs`, `size69e1.mjs`, `e2e69e1-*.log`, screenshots `artifacts/screenshots/prayer-*.png`;
    - leg 208: `mutate69d*`, `babel-polys69d.ts` (the per-file core-js probe); leg 207: `mutate69c2*`; leg 206: `escape_lines.py`, `cities-review-206.txt`; leg 205: `size69b.mjs`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/`); the earlier runners (`mutate63a.py` is the base).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container left running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–210 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 210):**
  - on CI: PR #246's first run green (7/7: engines 10m35s, e2e 8m46s and 14m9s, throttled 2m14s, lint 1m52s, unit 2m28s; media and web skipped by scope), merged;
  - locally: `verify:engines --self-test --engine chrome68` (41 runs as expected, 28 seeds caught; the app's walk with the picker on Tizen and webOS, en and ar); tools/engines 450 tests, `test/engines-onboarding.test.ts` 26; the walk's shots looked at;
  - 69e2a part 1: the affected folders' tests (5,279 passed), lint, typecheck of apps/tv and packages/data.
- **Not verified:**
  - **69e2a part 1 in a browser:** no e2e, no text-fit, no `build:tv`, no full `pnpm test`, no mutation yet; the clock's card has never been seen on screen.
  - The picker on a real TV with the TV's keyboard.
  - The prayer times against an authority's table for 30 November 2026 (core was checked against adhan-js tables in 69a).
  - **69d on the TVs:** `tizen.tvaudiocontrol` on the 2020 Samsung, the hide/show restore, the LG's `<video>.muted` (69g).
  - **A native read** of 69e1's 37 Arabic strings, 69e2a's 14 (`prayer.alert*`, `prayer.for*`, `prayerAlert.*`), 69c2's four strings, the GeoNames credit, leg 206's names: Omar's list.
  - Leg 205's list still stands (official Umm al-Qura calendar, MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, 68d2–69e2a on a TV, the Samsung halves of 66g, 67e, 68g, an HLS archive on the LG, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **`git merge --ff-only origin/main` fails after a merge when a local commit sits on the pushed head:** commit any dirty docs, then `git rebase origin/main` (only unpushed commits move; the remote relay branch stays a fast-forward). A rebased commit's sha changes: write shas into RELAY after the rebase.
- **Constants interpolated into `WALK_EXPRESSION`'s template must be declared above it** (a TDZ `Cannot access 'CITY_BOXES' before initialization` broke every engines test file at import).
- **`code-walk.test.ts` builds partial `WalkState`s with casts:** a new field read in `describeState` must be guarded with `typeof` (else "the prayer page: undefined rows").
- **The alert host's card is modal** (the Dialog's scrim, every key captured): a Pause or Mute card stays up for its whole length; nothing under it hears a key.
- **A python patch passed through a Bash heredoc lost a `\'` again:** write every patch script with the Write tool; use a typographic ’ in test titles, double-quoted TS strings for catalog text with a straight apostrophe.
- **Catalog strings with an apostrophe use double quotes;** the notice's hint avoids an ICU plural with an apostrophe (`{n}` only; n is always 10).
- **The length's words reuse `playerSettings.sleepFor`** ("10 minutes" / Arabic plurals).
- **The clock alerts at the rounded minute** (the page's shown minute), today's and tomorrow's times only: yesterday's late Isha past midnight is not alerted (a call).
- **The local engines self-test takes about 13 minutes;** the app's walk is about 38 s per platform now.

**Leg 209, still true:**
- **A Settings page that opens main's city picker host must bind its rows to its own screen** (a `screen` signal set at open), not `binding.nav.top`.
- **`dir="auto"` on a settings row's name** reads a Latin-first label left to right in Arabic: let the row take the page's direction.
- **A `guides__intro` line** (nowrap, ellipsis) with two times in it is cut at Larger text past about 70 English characters.
- **e2e with a pinned zone and day:** `test.use({ timezoneId: 'Asia/Riyadh' })`, onboard, then `page.clock.install({ time })` and `page.goto(...)`. Times on a row: `data-time` (rounded ms) checked against core's `prayerTimes` in node; the text as `h:mm AM`/`h:mm ص`.
- **Times are shown in the TV's zone even for a far city** (the engines' pinned zone shows Makkah's Fajr at 7:20 PM): by design.
- **`Navigator.Screen.zone(id)` returns `ZoneSpec`:** read `.count` as `(screen.zone('rows') as { count: number }).count`.
- **A new Settings row moves these pins:** `guides-state.test.ts`, `parental-view.test.ts`; e2e and the text-fit walk read the order from `settings-items.ts`.
- **The text-fit walk loops over `SETTINGS_ITEMS`:** a page with more states needs its own `if (item === '…')` block.
- **Mutation runner `check` mode:** `python -I -X utf8 -u artifacts/mutate69e1.py check` counts each pattern once before a run.

**Leg 208, still true:**
- **Chain dependent steps with `&&`;** rewrite a patch script with the Write tool instead of patching it.
- **`await controller.stop()` hangs under `FakeClock`:** `void player.stop(); await clock.advance(100)`.
- **A written-but-never-read private field passes lint and typecheck.**
- **`FakeVideo.muted` is a plain field;** `FakeEngine` logs `muted <bool>`; `FakeAvplay.log` holds every AVPlay call.
- **The per-file core-js probe:** `artifacts/babel-polys69d.ts`; a prop named `at` injects `es.array.at` (already in settings.js).
- **Local Playwright project name:** `--project=chromium`.

**Leg 207, still true:**
- **The Write tool decodes a backslash-u escape even inside a raw Python string:** count every mutation pattern before the run; rebuild such a line with `chr(92)`.
- **The app's own keyboard takes no Arabic from `page.keyboard.type`:** click its letter keys. **Onboarding with `&keyboard=own` breaks `typeInto`:** onboard without it, then `goto` with it.
- **A VirtualList's `renderItem` returns a component node** in VNode tests.
- **A catalog message of placeholders and punctuation only** fails `catalogs.test.ts`; Arabic strings have no Latin letters.
- **A lazy file's screens are painted through the component the file gives**, and **each lazy file with a loading screen needs its own screen id**.
- **tsx can't import `apps/tv/src/cities/cities.ts`** (CSS): import `city-book.ts`, `cities-data.ts`, `countries.ts` (vitest can import them: the root test does now).

**Leg 206 and older, still true:**
- **Write, Edit AND the Bash tool's command text decode backslash-u escapes:** placeholders filled by a Write-tool Python script with `chr(92)`, or `artifacts/escape_lines.py`.
- **pnpm 11 updates the lockfile by itself** for a new workspace package: commit it.
- **`git add -N`** puts new files in `git ls-files` for the names scan.
- **Node 22's ICU (CI) carries the same `islamic-umalqura` data as Node 24's.**
- **A lazy file may depend only on main:** its `import()` belongs in main.
- **No team, league or broadcaster names anywhere the scan reads** (`test/rights-names.test.ts`, `git ls-files`).
- **NFKD splits Arabic أ إ آ:** a tashkeel removal range must reach U+065F.
- **Don't pass `-c core.hooksPath=…` to git.**
- **The text-fit walk fails at XX:59** in its guide step: rerun after the hour.
- **A vitest mutant "killed" with every test passing** died by an unhandled error: grep `killed` lines without `failed`.
- **A new `__LABLO_TEST__` member goes in three places:** `test-hook.ts`, `env.d.ts`, `e2e/lablo-test.d.ts`.
- **Run vitest from the repo root.**
- **settings.js can import main-side modules free; main must never import a settings.js or cities.js module** (types only).
- **`toHaveBeenCalledWith(x)` fails for a call `(x, undefined)`.**
- **Settings has 16 rows** ("Prayer times" row 6, "My teams" row 5, "Reminders" row 4). **Settings › Player has 10 rows** ("Accessibility" row 9).
- **An i18n line with `{channel}` isolates the name with bidi marks;** e2e strips them with `stripIsolates` (the card's `{city}` too).
- **A JSX view's size:** `artifacts/size68d1.mjs`/`size69e1.mjs`; a plain module: `size69b.mjs`/`size69e.mjs`.
- **`normalize.ts` and core's `search.ts` have typed arrays:** keep them in workers.
- **The mock's `lablo.test1` feeds two live channels** (101 and 112). Channel 109 has no guide; 108 no logo.
- **An empty list zone's focus path is `<screen>/<zone>/-1`.**
- **A redundant guard can't die in mutation:** remove it before the run.
- **A fast e2e kill can be real or a flake:** always do the unmutated control run; never run mutation while a local e2e runs; wait for `DONE`; never edit sources or build during a mutation run.
- **A preview starts 600 ms after any rest on the live list.** The synthetic live stream opens for about 44 s before it fails.
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **A test that names a constant the code doesn't export yet can hang vitest:** add stubs first. A hung vitest: `taskkill /PID <pid> /T /F`.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` or `packages/core` change runs all 9; `pnpm-lock.yaml` runs all 9; a `tools/engines` change alone ran 7 (media and web skipped).
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.**
- **`gh pr merge` can get a GraphQL 500 and not merge:** use the REST PUT.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise;** for long waits store an answer on `window` and poll it.
- **Main-safe code at Chromium 68:** avoid `JSON.stringify` (+4.9 KB), a `Uint8Array` value, core's `search.ts`/`normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (use `Object.prototype.hasOwnProperty.call`), CSS `min()`/`max()`, `Intl.DisplayNames`. Free: `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `async`/`await`, `Object.values/entries/keys`, `padStart`, `.sort(`, `.filter(`, `.some(`, `.every(`, `indexOf`, `normalize`, `?.`, `??`, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, `Number.isSafeInteger`/`isInteger`, `Math`, `Date.UTC`, `localStorage`.
- **The root tsconfig checks `test/` and `e2e/` without JSX;** a module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live:** never edit app sources while e2e runs.
- **The full `pnpm test` can fail timing tests under load:** rerun those files alone first.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h; check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …` (no RW/FF: `artifacts/lg-drive.ts keys RW`), `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`; own keyboard: `artifacts/lg-drive.ts type <text>` then `tap Done`. Mute Lablo after every launch (`artifacts/21L-tools/mute.js`); put Fit and English back after checks.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid (ports 9998, 8080).

**Build and CSS:**
- **After a change to VirtualList, ListRow, row or tile CSS, or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI.
- **Budgets now:** Tizen main.js 469.2 of 500 KB before 69e2a (webOS 453.7); **settings.js 180.9 of 200** before 69e2a; ar.js 60.0; cities.js 114.0; workers: query 115.9, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its loader in main, a loading screen with its own id. Never set ms budgets from this PC.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:** one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done` (or a bounded foreground loop of 16 × 45 s). CI has 9 checks, about 15 min. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. `gh run rerun <run> --failed` once the run is done (repo public). A failure in every locale of one spec is not a flake.
- `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e.
- **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …`.
- **Python:** `newline=""` and `python -X utf8`; patch scripts with the Write tool; backslashes with `chr(92)`; `&&` between dependent commands. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: `read -t N < /dev/zero`. A foreground Bash call over 10 minutes moves to the background by itself.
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
- **Leg 210's calls (reversible, none blocking):** the 69e2 split (69e2a, 69e2b); the card modal for the alert's whole length (the host's card takes every key: leg 209's "a zap keeps it" is moot); one button per kind (OK, "Resume now", "Sound on"); lengths 5, 10, 15, 20, 30 min (10 default), a notice's card 10 min; a new city keeps the alerts; the clock covers today and tomorrow (no late alert for yesterday's Isha past midnight); a change that keeps a prayer alerted brings no second card that day; Pause with only a preview ends the preview, Mute silences it (69e2b); no new self-test seed for the city walk; the length's words reuse `playerSettings.sleepFor`.
- **Leg 209's calls:** the maths in main; the profile's `prayer` shape; a new city brings its country's method and drops the minutes, keeping Asr and far north; the city already set changes nothing; Asr standard for every country; times in the TV's zone even for a far city; the Hijri adjust row in 69f; "Far north" offers all three rules with `middle` default; the method names shown short.
- **Leg 208's calls:** one mute route for every Samsung (the TV's own mute); no `tv.audio` privilege; an unreadable `isMute` read as "not muted" before a mute and "muted" after; a `localStorage` mark for a left mute.
- **Legs 199–207's calls:** as listed in RELAY's rows.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap.

## Checks for Omar
1. **Jerusalem (decision above):** answer 1, 2 or 3.
2. **69e1w (nothing to press):** `artifacts/engines/onboarding-chrome68-tizen-ar-cities.png` and `-prayer.png` show the picker and the page on Chromium 68 (times in the engine's pinned zone).
3. **69e1, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (the 7th row) → "Choose your city" → OK → type `mecca` → OK → OK on Makkah: ten rows, Umm al-Qura, today's six times; OK on Isha → RIGHT three times: "3 min later"; Back: Isha three minutes later; the Method row, RIGHT: Muslim World League. Add `?locale=ar-SA`: the same in Arabic, the city's name at the right. Reload: the city and method are still there.
4. **Native read (Arabic):** 69e1's strings and 69e2a's 14 in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`): especially «حساب العصر» / «الجمهور» / «الحنفي», «خطوط العرض العليا», «سُبع الليل», «زاوية الشفق», the "later/earlier than computed" plurals, «اضبطه على وقت مسجدك المحلي», and now «التنبيه», «إشعار», «إيقاف مؤقت», «كتم الصوت», «المدة», «حان وقت الصلاة: … في …».
5. **69d, press these keys** (`pnpm dev`, the console): play a channel; `__LABLO_TEST__.mute(true)` answers `"stream"` and the sound stops; CH+/CH− zap silently; Back: the preview is silent; `__LABLO_TEST__.mute(false)` brings the sound back.
6. **69c2's picker** (`__LABLO_TEST__.openCityPicker().then(console.log)`; `springfield` → five rows with states; `مكة` → Makkah; About's GeoNames line), and the **native read** of 69c2's four strings, the credit and leg 206's names (`tools/cities/src/hand.ts`, `apps/tv/src/cities/countries.ts`, `artifacts/cities-review-206.txt`).
7. **69a–69c1 and 68f (no screen):** `pnpm exec vitest run packages/core/src/prayer-times.test.ts packages/core/src/hijri.test.ts apps/tv/src/cities test/rights-names.test.ts` pass. 69c's calls (city thresholds; Jordan/Palestine/Iraq on Egypt's method).
8. **Earlier "press these keys"** for 68e2 back to 66c: as in leg 205's list (RELAY rows 184–205).
9. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
10. **On the real TVs:** 69d's mute on the Samsung and the LG; the Samsung halves of 66g, 67e, 68g; 68d2–69e2a and the picker on a TV; an HLS archive on the LG; the LG's 2 h soak; the Samsung's 39s7 inflow rule, step 21's zaps and soak, step 58's Larger text; Audio Guidance (step 86).
11. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`; the Arabic texts' native read (RELAY rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1, 68e1, 68e2, 69c1, 69c2, 69e1, 69e2a).
12. **Release:** `pnpm release:check --no-build`.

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
