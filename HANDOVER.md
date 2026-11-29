# Lablo IPTV: relay leg 203 opening prompt (written by leg 202, 2026-11-30)

You are leg 203 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–201** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a, 68b1, 68b2, 68c, 68d1, 68d2 and 68e1. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 425 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 202 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). No TV check was run.
  - **Step 68e2 refined, built and merged** (RELAY "Refined in leg 202" and "Built in leg 202" under 68e2; architecture.md "Built in step 68e2"). **68e2 and 68e are ticked.**
    - **What Home's "Coming up for you" lists:** main's reminders (`HomeOptions.coming.list`, the reminder store's signal), those not ended at the read's minute, soonest first, each whose channel the query worker gives (one `itemsByKey`, `live`), at most 20. Not the followed texts' matches (a scan per opening would hold Home's loading on a TV; "Remind me of all" already makes them reminders).
    - **Where and how:** the first shelf (`HOME_COMING` first in `SHELF_ORDER`), hidden with none. Channel tiles (264 x 148, 6 in view): the channel's logo whole above a two-line caption (`home__programme`), else the channel's name at the top (the `Tile` badge slot, `home__programme-channel`); the caption is the programme's title over `comingWhen(i18n, start, clock)`: "On now", else "Today" or the **short** weekday ("Wed") and the time. **No "Tomorrow"** (too wide at Larger text: "Tomorrow 12:30 PM" ≈ 250 px of a 232 px caption).
    - **OK:** the guide's details over Home under `HOME_DETAILS` (`home-programme`; LiveApp paints Home for it; `HomeScreen` draws `ProgrammeDialog`), no "Guide channel"; Watch/Start over go to main's `watchProgramme` (shared with My teams' host): the player over Home, Back returns to Home.
    - **Read again:** with every shelf at each opening and on a catalog swap; alone (`refreshComing`, a subscription on main's list) whenever the list changes while Home is open (also under the dialog or the player), and after a load if the list changed while it read. The focus follows its programme (`tileId` = start + key).
    - `localDay` moved to `apps/tv/src/reminders/local-day.ts` (main.js); `follows-page.ts` re-exports it.
    - Word: `home.coming` ("Coming up for you" / «برامج قادمة لك»).
  - **PR #238, merged as `01830cb`** (green on the first run, 8/8, media skipped). Mutation 45/45 unit, 7/7 e2e. `verify:engines --self-test --engine chrome68`: all 41 as expected.
  - **Sizes:** main.js Tizen 455.3 → **458.1 KB**, webOS 441.6 → 444.4; settings.js 172.8 → **172.7 of 200**; ar.js 56.8; workers unchanged.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: step 68f, "Wording and limits"** (phase 14, PLAN-2 §6.7; small). Then 68g `[needs TV]` (Samsung), then step 69 (Ramadan and prayer pack, 7 legs).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 68**: "Refined in leg 195" (its 68e/68f notes), **68f** and 68g, 68e2's "Built in leg 202" (for context);
   - 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 201 and 202).
2. **docs/PLAN-2.md §6.7** ("No names or logos ship with the app"; the scan's risk on the Samsung).
3. **docs/architecture.md:** "Built in step 68e2", "Built in step 68e1", "Built in step 68c" (the scan), "Built in step 68b1" (the alert clock).
4. **For 68f** (grep; line numbers drift):
   - the catalogs `apps/tv/src/i18n/en.ts`, `ar.ts`, `catalogs.test.ts`; the store copy under `docs/store/`; the tests' and e2e's texts (the mock's titles only: "Clock and Tone", "نشرة الاختبار المسائية");
   - "Low-memory TVs scan fewer days": `EPG_WINDOWS` / `epgWindow` in `packages/core/src/epg-guide.ts` (the guide keeps fewer days by tier already; check whether the scan needs anything more), `packages/core/src/guide-scan.ts` (`scanGuide`, `GUIDE_SCAN_MAX`), `packages/data/src/extras-service.ts` (`scan`, `SCAN_SHIFT_MARGIN`, the cache), the `low` tier's meaning after ADR-015 (no supported TV is `low`: step 60);
   - "mutation covers the scan and the reminder clock": `apps/tv/src/reminders/reminder-clock.ts` (68b1's mutation list `artifacts/mutate68b1*.py` if present; grep `artifacts/`) and 68c's `artifacts/mutate68c.py`: find what those runs left uncovered rather than redoing them.
5. **Memory:** iptv-ui-test-gotchas (legs 196–202), iptv-text-fit-check, iptv-tv-bundle-polyfills, iptv-data-layer-test-gotchas, mutation-script-windows, iptv-parser-test-patterns, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-tv-autonomous-muted, iptv-lg-tv-devmode, iptv-relay-overlap-ci, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `da0dd7b` (RELAY tick 68e2/68e, leg 202's row), `01830cb` (PR #238's merge), `ce1b6ae` (68e2's tests and docs).
   - `origin/main` is `01830cb`; `origin/relay/iptv-20261101-214120` is `ce1b6ae` (the docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. On the LG only an HLS archive (66g) is left; 68d2/68e1/68e2 on a TV are unchecked (the LG has leg 200's 68d1 build). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box on AVPlay, 68g (`__LABLO_TEST__.scanGuides('news')` with a large guide; a reminder's alert over AVPlay), My teams with the own keyboard, Home's "Coming up for you".
   - Otherwise go on.
3. **Step 68f.**
   - **Refine first and write "Refined in leg 203" under 68f.** Questions to settle: what list of names the scan test checks (a list kept in the test, of team, league and broadcaster names; it scans `en.ts`, `ar.ts`, the store copy, and the tests'/e2e's literal titles; Arabic names too); whether "low-memory TVs scan fewer days" needs code (the guide's window per tier already bounds what is stored; the `low` tier has no supported TV since ADR-015) or only a test that pins it; which mutants the scan and the reminder clock still lack.
   - It is small: if it finishes early and the leg is light, refine step 69a next (prayer times in core), but don't start 69's build in the same leg unless very light.
   - Standard done applies (tests first, mutation with the list written first). No UI is expected, so no e2e/text-fit unless something on screen changes.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `01830cb..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep `✘`) and the trace (`gh run download <run> --name playwright-report-N`). For a known flake (memory iptv-ci-media-ffmpeg-apt): public again, then `gh run rerun <run> --failed`. For a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick 68f, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).
5. **After 68f:** 68g `[needs TV]` (skip when no TV answers), then step 69 (69a prayer times in core: refine first against 62a, `packages/ui/src/i18n/format.ts`, ADR-011).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `da0dd7b` (RELAY tick), on `01830cb` (PR #238's merge), on `ce1b6ae` (68e2's tests and docs), on `4d61e97` (68e2), on `1a97e70` (leg 201's handover).
  - The remote branch is at `ce1b6ae`; `origin/main` is at `01830cb`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 202 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 202's build of 68e2 (the LG still has leg 200's 68d1 build installed);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate68e2.py`, `mutate68e2-list.md` (with its results), `mutate68e2-unit.log`, `mutate68e2-unit-b.log`, `mutate68e2-e2e.log`, `mutate68e2-e2e-b.log`; leg 202's logs `typecheck68e2*.log`, `lint68e2*.log`, `test68e2.log`, `build68e2.log`, `engines68e2.log`, `e2e68e2-home.log`, `e2e68e2-textfit.log`, `e2e68e2-control*.log`, `e2e68e2-right.log`, `e2e68e2-nowrap.log`;
    - leg 201's `mutate68e1*` and logs, leg 200's `mutate68d2*`, the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/` with mute.js, heap.mjs…);
    - screenshots: `artifacts/screenshots/home-coming-{en-US,ar-SA}.png`, `text-fit/*-home-coming.png`, `text-fit/*-home-coming-details.png`; leg 201's `follows-remind-on-*`; leg 200's `lg200-*.png`;
    - the earlier runners (`mutate63a.py` is the base), `size68d1.mjs`, older files (`67b-ui.patch`, `67b2-draft/`: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–202 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 202):**
  - on CI: PR #238's first run green (8/8, media skipped: engines 10m53s, e2e 9m27s and 12m7s, throttled 2m19s, lint 1m30s, unit 2m3s, web 3m17s), merged;
  - locally: lint, typecheck (root and packages); `pnpm test` 10,654 passed (397 files); e2e `home.spec.ts` "Coming up" (en/ar) and its control run, `text-fit.spec.ts` (4, with "home-coming" and "home-coming-details" at both sizes); mutation 45/45 unit + 7/7 e2e; `verify:engines --self-test --engine chrome68` (all 41 as expected); `build:tv` (sizes above); screenshots of the shelf and the dialog in en/ar and at Larger text looked right.
- **Not verified:**
  - **The shelf's "Today" form in a text-fit look:** this leg's runs were past midnight (the weekday form showed); "Today 12:30 PM" is estimated ≈ 215 px of 232 at Larger text. CI ran at another hour and passed, so it was likely checked there.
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
- **The text-fit walk fails at XX:59** in its guide step (`text-fit.spec.ts` ~line 202, `programme-body` not found): the "next programme" then starts within the alert minute, and the alert card takes the OK. A time-of-day trap of the walk, not a regression: rerun after the hour. Don't take a text-fit mutant kill at :59 as real.
- **A vitest mutant "killed" with every test passing** died by an unhandled error (vitest exits 1): read the runner's tail (`N passed (N)`), and add a case that asserts instead.
- **Mutation patterns can match a sibling function** (`readComing` and `readChannels` share lines): `BAD-PATTERN 2`; extend the pattern with a unique next line.
- **Home's `close()` keeps `status` and `dispose()` keeps `screen`:** an async answer's guards must check `disposed` and the screen both (an empty Home doesn't throw in `keep`, so test there).
- **`signal.subscribe` (@preact/signals-core 1.14.5) runs its callback untracked:** reading signals inside it subscribes to nothing more.
- **The tile caption at Larger text is 232 px wide** (264 − 2 × 4 ring − 2 × 12): our words on a tile must fit it; "Tomorrow 12:30 PM" doesn't, the short weekday does.
- **e2e "Today" checks compute the local day in node** (a run past midnight shows the weekday): `new Date(start).toDateString() === new Date(now).toDateString()`.
- **`pnpm build:tv` segfaulted once** (exit 139, mid-webOS build, 7.8 GB free): a rerun passed.
- **Home's unit fakes:** `home-state.test.ts`'s `FakeEngine` gives a known live item whole (filtered by sources) and has `programme()`; `setup({ reminders })` gives `list`, `coming.watch`, `toggles`, `setNow`, `titles()`; `knowing(...items)`, `live(src, n, { logo, catchup })`, `rem(src, n, fromMin, title, length)`, `NOW` (2026-11-30 18:00 UTC). `home-screen.test.ts`'s clock is local (`new Date(2026, 10, 16, 18, 5)`).

**Leg 201, still true:**
- **My teams' text page rows:** row 0 the switch, row 1 "Stop following", matches from row 2 (testids `follow-row-0`, `follow-row-1`, `follow-row-2…`). With no match the focus starts on row 0.
- **A text-fit look that stores reminders must take them out after the look** (68e1's "zzzz" text, 68e2's `restartWith(page, { reminders: [] })`): later clock jumps alert, and the Reminders page's empty look expects none.
- **A new `__LABLO_TEST__` member goes in three places:** `apps/tv/src/test-hook.ts`, `apps/tv/src/env.d.ts`, and `e2e/lablo-test.d.ts`.
- **A reminder removed ahead of its alert minute leaves a `reminderSkips` entry:** a test expecting an empty profile after a remove must remove at or after the alert minute.
- **A malformed-entry case in a reader test must pass every other filter,** or the guard's mutant survives.
- **`async` costs nothing extra in main.js**; a `.then` rewrite saved 0 KB.
- **Python patch scripts through a Bash heredoc fail on quotes:** write them with the Write tool.

**Leg 200, still true:**
- **Run vitest from the repo root** (`pnpm exec vitest run apps/tv/src/...`): inside `apps/tv` it skips `test/vitest-setup.ts`, so Arabic assertions fail falsely.
- **settings.js can import main-side modules** at no settings.js cost; **main must never import a settings.js module** (it would pull it into main): move shared helpers to a main-side file (as `localDay` went to `reminders/local-day.ts`).
- **A dialog over a screen with a VirtualList:** draw the list on the screen's own `Screen`, never `binding.nav.top`.
- **The guide's details id `programme` collides in LiveApp** (it paints the guide for it): reuse the details with `createDetails({ id })` and paint the owner for that id (My teams: `follow-programme`; Home: `home-programme`).
- **`toHaveBeenCalledWith(x)` fails for a call `(x, undefined)`.**
- **e2e for a programme on 101:** `programmes(guideOf(ordered[0]), from, to)` from the mock; keys `xtreamKey('s1', 'live', ch.id)`; profile fields written with `restartWith(page, {...}, '/?locale=…')`; 101 and 112 both carry 101's guide.
- **The LG (memory iptv-lg-tv-devmode):** `pnpm tv keys --webos` lacks RW/FF (use `artifacts/lg-drive.ts keys RW`); a hidden bar eats the first key; put Fit and English back after checks; mock and inspector processes outlive TaskStop (end by port 8080/9998).
- **The RELAY CONTEXT CHECK fires at about 450k.**

**Leg 199, still true:**
- **A new Settings page touches many places** (settings-state.ts): the `SettingsItem` type and `SETTINGS_ITEMS`, `SETTINGS_SCREENS`'s concat, the option, the `Settings` field, the create, the items filter, the open branch, dispose, **and the returned object**; SettingsScreen.tsx's `itemText`, `data-pending`, `data-editing` and the render line. Pins: `guides-state.test.ts`, `parental-view.test.ts`, the two fakes, and `unmatched-screen.test.ts`'s pending sum.
- **An i18n line with `{channel}` isolates the name with bidi marks.**
- **A JSX view costs:** measure a module with `artifacts/size68d1.mjs`.
- **Settings has 15 rows** ("My teams" row 5, "Reminders" row 4).

**Leg 198 and older, still true:**
- **A guide deleted and stored again restarts at generation 1:** cache on the generation **and** `EpgMeta.updatedAt`.
- **`searchTerms` sorts by length only:** a cache key on a text's words needs its own `.sort()`.
- **`normalize.ts` and core's `search.ts` have typed arrays:** keep them in workers (never in main: +5 KB).
- **The mock's `lablo.test1` feeds two live channels** (101 and 112). The adult channel 109 has no guide. Channel 108 (radio) has no logo.
- **An empty list zone's focus path is `<screen>/<zone>/-1`.** OK on an empty zone never reaches `onSelect`.
- **The Arabic catalog test needs an Arabic letter in every Arabic string.**
- **Settings' intro line (`guides__intro`) is one line:** with Larger text, about 97 English characters fit.
- **The wide dialog's buttons wrap** (about 1,104 px for the row): short labels for a toggle that changes width.
- **`page.clock.install()` before onboarding survives `page.reload()`**; mid-test it works when a `page.goto` follows.
- **A redundant guard can't die in mutation:** check before the run whether another covers it, and remove it.
- **A new optional profile field touches:** its module; `profile.ts`; `source-removal.ts` (a source's data); `index.ts` and `client.ts`; `check-backup`'s `KEPT_MARKERS`.
- **`pnpm e2e:web --project=tv e2e/backup-api.spec.ts --workers=1`** with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef` runs locally in about 25 s.
- **`DetailsTarget`'s times are the grid's** (UTC minutes after the tvg-shift): a `ProgrammeMatch`'s and a `Reminder`'s are too.
- **A clock jump of 4+ hours with no key ends the live list's preview** (67d2).
- **`openSettings` (e2e/settings-rows.ts) presses UP once and expects the header:** call it from the list's row 0.
- **Settings › Player has 10 rows:** "Still watching?" row 5, the sleep timer row 6, "Preview while browsing" row 8, "Accessibility" row 9.
- **A fast e2e kill can be real, or a flake:** always do the unmutated control run, and look at where it failed. Never run mutation while a local e2e runs; wait for the runner's `DONE` line.
- **A preview starts 600 ms after any rest on the live list, in every e2e.**
- **With the default e2e mock, the synthetic live stream opens for about 44 s** before it fails.
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **A test that names a constant the code doesn't export yet can hang vitest for good:** add stubs (or the code) first. A hung vitest: `taskkill /PID <its pnpm pid> /T /F`.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **The mock's archives stop at now** (66a).
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` change runs all 9.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e or a mutation run is going.
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`** (the alert host has its own root: use `e2e/alerts.ts`).
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), core's `search.ts` and `normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; CSS `min()`/`max()`.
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
  - Tizen main.js 458.1 of 500 KB (webOS 444.4);
  - settings.js 172.7 of 200;
  - ar.js 56.8 of 200;
  - workers: query 113.9, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its own loader, loading screen and budget line. e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–17 min (media is last when it runs; it is skipped without player changes). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`; write patch scripts with the Write tool (heredocs break on quotes and on `\'`). No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`. No `prettier` binary in the repo (lint is eslint). This shell's `date` prints "EST" but shows local wall time.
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
- **Leg 202's calls (reversible, none blocking):**
  - "Coming up for you" lists the reminders only, not the followed texts' matches without one;
  - it is Home's first shelf, hidden with none;
  - the tile's day is "Today" or the short weekday (no "Tomorrow": too wide at Larger text); started ones say "On now";
  - without a logo, the channel's name at the top of the tile;
  - OK opens the guide's details over Home; Watch/Start over share My teams' path.
- **Leg 201's calls:** "Remind me of all" is row 0 of a text's page; off stops the adds and the added reminders stay; a reminder taken out ahead of its alert is never auto-added again (until the user adds it), 100 skips kept in the order taken out; matches on air or within their alert minute are never auto-added; the runs after a guide/catalog swap, a switch on, and once after the start; no "full" line; no per-text count.
- **Leg 200's calls:** the details over My teams reuse the guide's dialog under their own id; no "Guide channel" there; on air "Watch live" first, "Start over" only with the archive; a channel gone or locked at OK plays nothing.
- **Leg 199's calls:** "My teams" is a Settings row after "Reminders", in settings.js ("My teams" / "فرقي"); texts in the order added, equal ignoring case, 40 code units; "Stop following" asks nothing.
- **Leg 198's calls:** the scan reads titles only; a word matches anywhere in the title; 500 kept per text; hidden channels stay, locked never.
- **Legs 190–197's calls:** as listed in RELAY's rows (reminders page in settings.js, "Remind me" / "Reminder set", previews, the sleep timer, "Preview while browsing" on by default).
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **settings.js headroom:** about 27 KB left; a later Settings-heavy step may need a lazy file of its own. **main.js headroom:** about 42 KB.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (and 68f's wording limits).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s), **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`): constants; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap (its guide step could pick a programme 2+ minutes ahead).

## Checks for Omar
1. **Press these keys for 68e2** (`pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it):
   - In the guide, OK on two programmes to come and "Remind me" on each (or Settings › My teams › "clock" › "Remind me of all" On).
   - UP to the header, RIGHT to "Home", OK: "Coming up for you" first, the soonest first; each tile the channel's logo over the programme's title and "Today 9:30 PM" (or "Wed 9:30 PM" for a later day).
   - OK on one: its details over Home, "Reminder set" focused, "Watch the channel", "Close" (no "Guide channel"). OK: "Remind me". Back: that tile is gone, the focus on the one in its place.
   - OK on another, RIGHT, OK on "Watch the channel": the channel plays over Home; Back returns to Home.
   - `?locale=ar-SA`: the same, mirrored («برامج قادمة لك», «اليوم»).
   - Settings › Player › Accessibility › Larger text: the tiles still fit.
2. **68e1:** Settings › My teams › "clock" › row 0 "Remind me of all" Off → On; Settings › "Reminders" lists the matches more than a minute ahead; one removed stays out after a reload; Off keeps them.
3. **68d2 / 68d1:** My teams › "clock": OK on a match to come ("Remind me", "Watch the channel", "Close"), on a match on air ("Watch live", "Start over" on "Lablo Test 1 SMPTE"); the page by day ("Today", "Tomorrow"); "CLOCK" adds no second row; Arabic "نشرة".
4. **68c (no screen):** in `pnpm dev`, the console: `__LABLO_TEST__.guideMatches('clock').then(console.log)`; `__LABLO_TEST__.remindFollows()` resolves `true`.
5. **68b2 / 68b1:** two reminders set in the guide, then Settings › "Reminders": two rows in time order; a programme starting within a few minutes: a minute before, the card "Starting in 1 minute" with "Watch" and "Dismiss".
6. **67d2, 67d1, 67c2, 67c1, 67b2, 66f–66c:** as in RELAY's rows 184–194.
7. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
8. **On the real TVs:** the Samsung halves of 66g, 67e and 68g; 68d2, 68e1 and 68e2 on a TV; an HLS archive on the LG. A leg does these when a TV answers by itself.
9. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons. **Audio Guidance** on an LG that offers it (step 86).
10. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: the lists in RELAY's rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1, 68e1 and **68e2** («برامج قادمة لك»; "فرقي" may want another title).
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
