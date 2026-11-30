# Lablo IPTV: relay leg 209 opening prompt (written by leg 208, 2026-11-30)

You are leg 209 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–207** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a, 69b, 69c (69c1 + 69c2). Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 480 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 208 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g skipped.
  - **Step 69d (mute) refined, built and merged** (RELAY "Refined in leg 208" and "Built in leg 208" under 69d; architecture.md "Built in step 69d"). **69d is ticked.**
    - **Samsung's docs (read by a web-fetch agent, quoted in the refine):** AVPlay has no mute or volume call; `disableAudioStream()`/`enableAudioStream()` exist but "This API is available in TV since Tizen 6.5" (not the 2020 set). `tizen.tvaudiocontrol.setMute`/`isMute` (since 2.3) "simply disables any sound" (the TV's own mute, Voice Guide's speech too); its privilege `tv.audio` "has been deprecated since 5.0", so **config.xml got no privilege** (a comment says why).
    - **The engine API:** `PlayerEngine.setMuted(muted)` (kept for every later load, safe with nothing loaded) and `EngineCaps.mute`: `stream` (the `<video>`'s `muted`), `device` (the TV's mute), `none` (AVPlay with no `tvaudiocontrol`). `Html5Engine` keeps a desktop browser's autoplay mute through an unmute (`autoMuted`); `FallbackEngine` mutes both engines and says `device` when either does; `PlayerController.setMuted`, `muted`, `muteKind`; `FakeEngine` has `muteKind`, `muted` and logs `muted <bool>`.
    - **`TvMute`** (`packages/platform-tizen/src/tv-mute.ts`): mutes only while Lablo wants silence and the page shows; a TV the viewer had muted is never taken over; gives the sound back (its own mute only) on the mute's end, `visibilitychange` to hidden, `pagehide`, and before `exitApp`; mutes again on show; an unreadable `isMute` reads "not muted" before a mute and "muted" after. A `localStorage` mark `lablo.tvMuted` lives while its own mute is on: `createTizenPlatform` unmutes a TV still muted under a mark at the next start. One `TvMute` per run, made with the engines.
    - **Test hook:** `__LABLO_TEST__.mute(on)` makes the app player if needed, sets its mute and answers `muteKind` (`'stream'` on the desktop and the LG, `'device'` expected on the Samsung).
    - **Sizes:** main.js Tizen 461.8 (+2.2), webOS 446.2 (+0.4); settings.js 173.2, ar.js 57.0, cities.js 113.8, workers unchanged. No new polyfill (per-file Babel probe `artifacts/babel-polys69d.ts`, Chromium 68 targets).
    - **PR #244, merged as `b40faf1`** (green on the first run, 9/9). Mutation 68/68 (`artifacts/mutate69d-list.md`). `pnpm test` 10,912 passed (408 files).
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **then step 69e, "Prayer settings and alerts"** (refine first, and probably split it: notes below). Then 69f (Ramadan), 69g `[needs TV]` (pause and mute by alert on both TVs: uses `__LABLO_TEST__.mute`).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 69**: its "Refine first against" list, then every "Refined in"/"Built in" block of 69a, 69b, 69c (69c1, 69c2) and **69d (leg 208's)**, and the text of 69e, 69f, 69g;
   - 68g, 66g, 67e (`[needs TV]`, with their "LG half run in leg 200" lines);
   - the last progress rows (legs 207 and 208).
2. **docs/architecture.md** "Built in step 69a" through "Built in step 69d"; **docs/PLAN-2.md §6.8**.
3. **For 69e (prayer settings and alerts), the files to refine against:**
   - the alert clock model: `apps/tv/src/reminders/reminder-clock.ts` (one timer for the soonest, at most an hour ahead because a TV's clock can jump; late is now; none while hidden; each alerts once; words fixed when queued; `until` on the alert) and `apps/tv/src/alerts/alert-host.ts` (62a: priorities, `ALERT_PRIORITY.high` 2 is reserved for 69e's pause and mute; answers `timeout`/`closed`/`replaced`; the card in an `aria-live` region);
   - the Settings page pattern: `apps/tv/src/settings/settings-state.ts`, `settings-items.ts` (15 rows; "Reminders" row 4, "My teams" row 5), `PlayerSettingsPage.tsx` and `player-settings.ts` (choice rows), `reminders-page.ts`/`RemindersPage.tsx`, `follows-page.ts`; the pins a new page touches (memory iptv-ui-test-gotchas, leg 199's touch list);
   - the profile: `packages/data/src/profile.ts` and `apps/tv/src/player/player-memory.ts` (a new optional profile field touches five places: the module, profile.ts, source-removal, exports, check-backup's pinned KEPT_MARKERS; memory iptv-data-layer-test-gotchas). The chosen city (id, names, coordinates) goes in the profile so main never loads cities.js to compute times (69c's refine);
   - the maths: `packages/core/src/prayer-times.ts` (`prayerTimes(day, place, options)`: methods, `asr`, `highLatitude` default `middle`, per-prayer `adjust` minutes, `ramadan`), `packages/core/src/hijri.ts` (adjust −1/0/+1: a 69e setting), the country table's default methods (`apps/tv/src/cities/countries.ts`, `book.country(code)`);
   - the picker's way in: `apps/tv/src/lazy/cities-file.ts` (`createCityPickerHost`, `pick(answer)`), replacing `__LABLO_TEST__.openCityPicker()` as the way in;
   - the mute and pause: `PlayerController.setMuted`/`muteKind`/`pause`/`resume` (`packages/player/src/controller.ts`), `apps/tv/src/player/player-state.ts`; what "Pause" means for a live stream (live rewind and Start over exist: steps 66a–66f) versus a movie;
   - times on screen: `packages/ui/src/i18n/format.ts` (`formatTime`, the TV's zone; ADR-011 Western digits in Arabic).
4. **Memory:** iptv-prayer-times-sources, iptv-store-build-test-copy, iptv-ui-test-gotchas, iptv-data-layer-test-gotchas, iptv-tv-bundle-polyfills (updated this leg), iptv-samsung-tv (updated this leg: the mute check for 69g), use-write-tool-for-doc-batches (updated this leg), write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-text-fit-check, iptv-lg-tv-devmode, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `3f94d03` (RELAY tick 69d, leg 208's row), `b40faf1` (PR #244's merge), `b062247` (69d).
   - `origin/main` is `b40faf1`; `origin/relay/iptv-20261101-214120` is `b062247` (the docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. On the LG only an HLS archive (66g) is left; 68d2/68e1/68e2/69c2/69d on a TV are unchecked (the LG has leg 200's 68d1 build). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box on AVPlay, 68g (`__LABLO_TEST__.scanGuides('news')` with a large guide; a reminder's alert over AVPlay), My teams with the own keyboard, Home's "Coming up for you", the city picker with the own keyboard, and **69d's mute** (`__LABLO_TEST__.mute(true)` answers `'device'`, `tizen.tvaudiocontrol.isMute()` is true; Home and back gives the sound back while away; `mute(false)` restores it). Note: a TV-mute test also silences the TV, which is fine (Omar wants it muted), but **always end with the TV's mute as Lablo found it**.
   - Otherwise go on.
3. **Refine 69e, write the refine into RELAY under 69e, then build the first part** (standard done; "e2e with the clock pinned"). Questions the refine must answer:
   - **The split:** 69e as written holds a Settings page (city, method, Asr, minutes per prayer, an alert per prayer: Off / Notice / Pause / Mute, with a length), the profile fields, the alert clock, pause/mute and their end, the Hijri adjust setting, and the Chromium 68 engines walk that types a city (moved there from 69c2). Likely 69e1 = the page, the profile, the picker's way in, today's times shown on the page, the engines walk; 69e2 = the alert clock, Notice/Pause/Mute, the end (time or OK), Voice Guide's rule. Each must fit one leg.
   - **Where the maths run:** main (simplest for a clock in main; prayer-times.ts is pure ES2019, Math only: measure its minified size with `artifacts/size69b.mjs`) or the extras worker (its comment names "the prayer maths"). main.js has about 38 KB headroom on Tizen.
   - **Pause on live:** pausing a live channel for 10–20 minutes, then resuming (from the paused point, or the live edge?); a movie resumes where it paused. What happens when the viewer zaps or closes the player during the alert's length.
   - **Mute's end:** at the length's end or on OK, `setMuted(false)`; a zap keeps the mute (69d). With `muteKind` `device` and the screen reader on, a mute would silence Voice Guide reading the card: choose a rule (pause instead, or mute after the card was read) and say it. With `muteKind` `none`, mute falls back to pause (say so on the page or in the alert).
   - **Defaults:** method from the city's country (`book.country`), Asr Shafi'i (Hanafi for Pakistan, India, Bangladesh, Afghanistan, Turkey?), high-latitude `middle`, alerts Off by default (an alert nobody asked for is a surprise), the Hijri adjust 0.
   - **The clock and the day:** the TV's local day for `prayerTimes` (`local-day.ts`), a day boundary while the app is open, the TV's zone vs the city's (a city picked far away: times shown in the TV's zone, or refuse?), sunrise is no prayer (no alert by default, or none at all?).
   - **Privacy and backup:** the city in the profile, sealed in backup and sync; a "no plaintext" check if it crosses the server (it does, inside the sealed profile: extend `e2e/no-plaintext.ts`'s list if needed).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `b40faf1..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher (and no second waiter: a foreground wait over 10 minutes moves to the background by itself);
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep the failure mark) and the trace (`gh run download <run> --name playwright-report-N`). For a known flake (memory iptv-ci-media-ffmpeg-apt): public again, then `gh run rerun <run> --failed`. For a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `3f94d03` (RELAY tick 69d), on `b40faf1` (PR #244's merge), on `b062247` (69d), on `a487ac4` (leg 207's handover).
  - The remote branch is at `b062247`; `origin/main` is at `b40faf1`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 208 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 208's build (with the mute; the LG still has leg 200's 68d1 build installed);
  - `.cache/geonames/` (cities15000.zip, alternateNamesV2.zip of 2026-11-29, countryInfo.txt), `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - leg 208: `mutate69d.py`, `mutate69d-list.md` (with results), `mutate69d-unit.log`, `mutate69d-e2e.log`, `babel-polys69d.ts` (the per-file core-js probe at Chromium 68: `pnpm exec tsx artifacts/babel-polys69d.ts <files>` from the worktree), `build69d.log`, `lint69d.log`, `typecheck69d.log`, `test69d.log`, `e2e69d-*.log`;
    - leg 207: `mutate69c2*`, screenshots `artifacts/screenshots/city-picker-*.png`; leg 206: `mutate69c1*`, `escape_lines.py` (re-escape non-ASCII on given lines), `cities-review-206.txt`; leg 205's `mutate69b*`, `size69b.mjs`; leg 204's `mutate69a*`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/` with mute.js, heap.mjs…);
    - the earlier runners (`mutate63a.py` is the base), `size68d1.mjs`, older files (`67b-ui.patch`, `67b2-draft/`: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–208 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 208):**
  - on CI: PR #244's first run green (9/9: engines 9m18s, media 17m56s, e2e both halves and throttled, lint 1m25s, unit 2m30s, web 3m3s), merged;
  - locally: lint (whole repo), typecheck (root and packages); `pnpm test` 10,912 passed (408 files, 14 skipped as before); mutation 68/68 (66 unit, 2 e2e) plus an unmutated control run; `build:tv` (sizes above, no new polyfill by the per-file probe); e2e `mute.spec.ts` (the desktop's `<video>` muted through the preview, the player and two zaps, unmuted after).
- **Not verified:**
  - **69d on the TVs:** `tizen.tvaudiocontrol` on the 2020 Samsung (does it work without a privilege, does the TV show its mute icon, does `isMute` read right), the hide/show restore on a TV, the LG's `<video>.muted` (69g).
  - **The folding and the picker on Chromium 68 itself** (no walk types a city yet: 69e).
  - **A native read** of 69c2's four Arabic strings, the Arabic credit, and leg 206's 149 written and 24 corrected names: Omar's list.
  - **GeoNames' own Arabic for the smaller towns** (15,000–50,000): rules only.
  - Leg 205's list still stands: the official Umm al-Qura calendar itself; primary authorities' tables for MWL, ISNA, Egypt, Karachi; the engines' bidi probe with leg 203's string locally; main's `onGuides`/`onCatalog` runs of "Remind me of all"; 68d2, 68e1, 68e2 and 69c2 on a TV; the Samsung halves of 66g, 67e, 68g; an HLS archive on the LG and an archive's end on either TV; black flashes by eye; timers while hidden; the TV's own screensaver after a rested preview; real providers (HLS sessions vs `max_connections`, archive lag, paused live connections); pointer users on the LG; the real services of step 34; a 2026 Samsung's user agent; the stores' answers; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A patch script that edits another patch script failed its assert, and the original then ran anyway** because the two commands were chained with `;` (RELAY got 69d's tick and row before the merge; undone by hand). Chain dependent steps with `&&`, and rewrite a patch script with the Write tool instead of patching it.
- **`await controller.stop()` hangs under `FakeClock`:** `void player.stop(); await clock.advance(100)`.
- **A written-but-never-read private field passes lint and typecheck** (`Html5Engine.muted` did): mutation finds it as an equivalent. Likewise a null check whose `catch` already covers the null: use `?.` instead.
- **`FakeVideo.muted` is a plain field** (not logged); `FakeEngine` logs `muted <bool>` in `log`; `FakeAvplay.log` holds every AVPlay call.
- **The per-file core-js probe** is now `artifacts/babel-polys69d.ts` (TV_TARGETS, Chromium 68): run it on each touched file and on `git show HEAD:<file>` copies, then diff. `es.array.push` is the only module the player files inject.
- **Local Playwright project name:** `--project=chromium` (one spec: `pnpm exec playwright test e2e/mute.spec.ts --project=chromium --workers=1`).
- **Web-fetch agent and Samsung's pages:** the AVPlay reference is long; ask for the verbatim section by method name (its summary once claimed `enableAudioStream` was absent). The privileges page `.../guides/fundamentals/api-privileges.html` is a 404 now.

**Leg 207, still true:**
- **The Write tool decoded a backslash-u escape even inside a raw Python string** in a mutation runner: count every mutation pattern against its file before the run (load the runner, check each `old` occurs once; leg 208's `check69d.py` pattern in the job tmp did this in one command), and rebuild such a line with `chr(92)`.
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
- **A vitest mutant "killed" with every test passing** died by an unhandled error: read the runner's tail (grep `killed` lines without `failed`).
- **Home's `close()` keeps `status` and `dispose()` keeps `screen`;** **`signal.subscribe` runs its callback untracked;** **the tile caption at Larger text is 232 px wide;** **e2e "Today" checks compute the local day in node;** **`pnpm build:tv` segfaulted once** (rerun).
- **My teams' text page rows:** row 0 the switch, row 1 "Stop following", matches from row 2. **A text-fit look that stores reminders must take them out after.**
- **A new `__LABLO_TEST__` member goes in three places:** `apps/tv/src/test-hook.ts`, `apps/tv/src/env.d.ts`, `e2e/lablo-test.d.ts` (plus its source in `main.tsx`'s `installTestHook` call: positional, `mute`'s is the 8th).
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
- **A fast e2e kill can be real, or a flake:** always do the unmutated control run. Never run mutation while a local e2e runs; wait for the runner's `DONE` line. Never edit sources or build while a mutation run is going.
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
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `async`/`await`, `Object.values`/`entries`/`keys`, `padStart`, `.sort(`, `.filter(`, `.some(`, `.every(`, `indexOf`, `normalize`, optional chaining, `??`, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, CSS `calc()`, `Number.isSafeInteger`, `Number.isInteger`, `parseInt`, `Math` functions, `Date.UTC`, `localStorage`, `addEventListener`.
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
- **After a change to VirtualList, ListRow, row or tile CSS, or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker).
- **Budgets now:**
  - Tizen main.js 461.8 of 500 KB (webOS 446.2);
  - settings.js 173.2 of 200; ar.js 57.0 of 200; cities.js 113.8 of 200;
  - workers: query 113.9, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`**, its loader in main, a loading screen (with its own id) where a screen waits on it, and gets its budget line by itself. e2e can't import a module that imports CSS. Never set ms budgets from this PC.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:** one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done` (start only one); wait about 20 s after `gh pr create` or a push, then check the checks show as pending. CI has 9 checks, about 13–18 min (media took 17m56s this leg). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
- `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`; write patch scripts with the Write tool; build backslashes with `chr(92)`; chain dependent commands with `&&`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`. No `prettier` binary in the repo (lint is eslint). This shell's `date` prints "EST" but shows local wall time. A foreground Bash call over 10 minutes moves to the background by itself (don't start a second waiter on the same thing).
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
- **Leg 208's calls (reversible, none blocking):** one mute route for every Samsung (the TV's own mute, not `disableAudioStream` on Tizen 6.5+); no `tv.audio` privilege; an unreadable `isMute` read as "not muted" before a mute and "muted" after; a `localStorage` mark for a left mute; the mute kept on the `<video>` too under AVPlay; no mute key and no screen until 69e.
- **69e will raise:** the Voice Guide rule with a `device` mute (pause instead, or mute after the card was read), and what "Pause" means on a live channel. Bring either as a needs-you only if the refine can't settle it reversibly.
- **Leg 207's calls:** the picker in cities.js; rows joined in code; the state only where the shown name repeats in that language; an Arabic name cut at a comma; the duplicate Milford row out; the credit in About and the terms now; the Chromium 68 typing walk moved to 69e.
- **Leg 206's calls:** the thresholds as refined; towns under 50,000 only with GeoNames' Arabic name; left out by feature code: `STLMT`, `PPLW`, `PPLQ`, `PPLH`, `PPLS` (and `PPLX`); excluded rows (Sultanah, "Douane", Ţarīf Kalbā, duplicates); English names kept from GeoNames ("Makkah", "Madinah", "Kuwait City"), Mecca/Medina as search words; "Türkiye"; «عُمان» / «عمّان»; US and Canadian rows carry the state or province.
- **Leg 205's calls:** 69b's adjust outside −1/0/+1 answers `null`; default methods from praytimes.org's regions, with JO, PS, IQ under `egypt` and France/Turkey under `mwl`.
- **Legs 199–204's calls:** as listed in RELAY's rows.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **settings.js headroom:** about 27 KB. **main.js headroom:** about 38 KB (69e's prayer maths and Hijri table may land in main or in the extras worker: 69e decides).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. **The speed thresholds** (25 / 10 / 3 Mbit/s), **Start over's live edge** (2 minutes): constants. **The limiter fails closed.** **Preview deployments at step 34:** own database or none.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap.

## Checks for Omar
1. **Jerusalem (decision above):** answer 1, 2 or 3.
2. **69d, press these keys** (`pnpm dev`, a source added, the browser console): play a channel (OK on the list); `__LABLO_TEST__.mute(true)` answers `"stream"` and the sound stops; CH+ and CH− zap with no sound; Back to the list: the preview is silent; `__LABLO_TEST__.mute(false)` brings the sound back. No screen changes.
3. **69c2, press these keys** (`pnpm dev`, a source added so the live screen shows):
   - in the console: `__LABLO_TEST__.openCityPicker().then(console.log)` → "Choose your city" opens on the field;
   - OK, type `springfield` → five rows with MO, MA, IL, OR, OH; DOWN through them; Back → the field;
   - OK, replace the text with `مكة` (or `mecca`) → "Makkah, Saudi Arabia"; DOWN, OK → the console logs 104515 and the live screen is back;
   - open it again, Back on the field → the console logs null;
   - add `?locale=ar-SA` → Arabic rows, the name at the right; `&keyboard=own` → the app's keyboard;
   - Settings › "About Lablo" › the first row: the GeoNames line under the disclaimer.
4. **Native read (Arabic):** 69c2's four strings and the credit (in `apps/tv/src/i18n/ar.ts` under `cities.` and `GEONAMES_CREDIT.ar` in `packages/protocol/src/legal.ts`); leg 206's names in `tools/cities/src/hand.ts` (149 written, the unsure ones first: حاجياوة, سوق أربعاء الغرب, المقارسة, امبره, تغانمين, بن جرار, ناصر; 24 corrected) and the 52 country names in `apps/tv/src/cities/countries.ts` (`artifacts/cities-review-206.txt` lists every Arab city's chosen name next to GeoNames' own); whether «سبرينج فيلد» / «سبرينغفيلد» should be one spelling.
5. **69c1 (no screen):** `pnpm exec vitest run apps/tv/src/cities` passes. In `pnpm dev`, `__LABLO_TEST__.findCities('مكة').then(console.log)` gives Makkah first.
6. **69b (no screen):** `pnpm exec vitest run packages/core/src/hijri.test.ts` passes (30); `hijriFromCivil({ year: 2026, month: 11, day: 30 })` gives 20 Jumada al-Akhirah 1448.
7. **69c's calls:** the city thresholds; whether Jordan, Palestine or Iraq should default to another method than Egypt's; a missing country.
8. **69a (no screen):** `pnpm exec vitest run packages/core/src/prayer-times.test.ts` passes (47). **69a's calls:** "Gulf" is Kuwait and Qatar; Umm al-Qura's Isha is 120 minutes in Ramadan.
9. **68f (no screen):** `pnpm exec vitest run test/rights-names.test.ts` passes; skim its list and the "left out on purpose" comment.
10. **Press these keys for 68e2, 68e1, 68d2/68d1, 68c, 68b2/68b1, 67d2–66c:** as in leg 205's list (RELAY's rows 184–205).
11. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
12. **On the real TVs:** 69d's mute on the Samsung (the TV's own mute icon, the sound back after Home) and the LG; the Samsung halves of 66g, 67e and 68g; 68d2, 68e1, 68e2 and the picker on a TV; an HLS archive on the LG; the LG's 2 h soak; the Samsung's 39s7 inflow rule, step 21's zaps and soak, step 58's Larger text; Audio Guidance (step 86).
13. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: the lists in RELAY's rows for 64b, 66c–66f, 67b2, 67c2, 67d2, 68b1, 68b2, 68d1, 68e1, 68e2, 69c1 and 69c2.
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
- **Counsel:** the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry. The speed test downloads up to 25 MB per check: worth a line in the help text. About will need the adhan-js MIT notice only if its data ships (today test data only). **GeoNames (CC BY 4.0) is credited** on About's info page and in the terms (`GEONAMES_CREDIT`, step 69c2): counsel may reword it, keeping the source, the licence and its address, "changed", and "as is".
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-three CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
  - Candidate 72 (leg 203): no team, league or broadcaster names in code, tests or store copy; sample channels use invented names; `test/rights-names.test.ts` enforces it.
  - Candidate 73 (leg 206): `pnpm cities` regenerates the city list by hand (never CI); a new lazy file's `import()` lives in main (`apps/tv/src/lazy/`), and (leg 207) its screens are painted through the component it gives, with a loading screen id of its own.
