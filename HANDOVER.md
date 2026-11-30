# Lablo IPTV: relay leg 215 opening prompt (written by leg 214, 2026-11-30)

You are leg 215 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–213** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69e, 69f1. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 540 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 214 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g skipped.
  - **69f2 refined, built and merged; 69f ticked** (RELAY 69f2's "Refined in leg 214" and "Built in leg 214"; architecture.md "Built in step 69f2"):
    - `packages/data/src/hijri.ts`: a new optional profile field `hijri` `{ show?: true; adjust?: -1 | 1 }` (`hijriOf`, `sameHijri`, `applyHijri`; edit kind `hijri`; backup marker), separate from `prayer` so the date needs no city;
    - main's store: `hijri`, `adjust`, `setHijri` (one `writer` for both fields, each its own count); **`isRamadan(day, adjust)`, `prayerDayTimes(doc, day, adjust, withAdjust)`, `ramadanCountdown(doc, now, adjust)` take the adjust as a required argument**; the alert clock has a required `adjust` option (armed again on a change);
    - `apps/tv/src/prayer/hijri-date.ts`: `hijriToday`, `shownHijri`, `hijriText` ("14 Ramadan 1448" / «14 رمضان 1448»; 12 month keys `hijri.m1`…`hijri.m12`, each the whole pattern);
    - Settings › "Prayer times": rows 10 "Hijri date" (On/Off, today's date on its line) and 11 "Adjust the Hijri date" (1 day behind / Umm al-Qura / 1 day ahead); **without a city the page has 3 rows** (`NO_CITY_ROWS`), with one 12;
    - the live header shows the date **in the meta line's place, by the clock** (`live-hijri`); Ramadan's countdown wins; the info bar shows it after the countdown, before the clock (`player-hijri`);
    - e2e `e2e/hijri.spec.ts`; pins moved in `prayer-settings`, `prayer-alerts`, `text-fit` and the engines walk (`PRAYER_EMPTY_ROWS` 3, `PRAYER_PAGE_ROWS` 12); mutation 72/72.
  - **PR #250, merged as `04246b8`.** CI 9/9 on the first run.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **69g `[needs TV]`** (skip likewise), **then step 70** (the licence's design, 3 legs: 70a first).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 70** (line ~1703): "Refine first against", 70a (ADR-016 and the schemas: `packages/protocol/src/licence.ts`, the config's `licence` policy, sign-config, `docs/store/payments-questions.md`), and 70's later sub-steps;
   - 68g, 66g, 67e, 69g (`[needs TV]`);
   - the last progress rows (legs 213 and 214).
2. **docs/PLAN-2.md §6.1, §4 and §9** (the licence, the trial, the stores' payment questions); ADR-005, ADR-006, ADR-013 in `docs/adr/`.
3. **For 70a, refine first against** (RELAY 70's list): `packages/crypto/src/backup.ts`, `backup-code.ts`, `sign.ts`; `packages/protocol/src/config.ts`, `pairing.ts`, `wire.ts`; `tools/sign-config`; `packages/data/src/backup-service.ts:619-635`. Write the refinement into RELAY 70a before building. 70a is schemas and an ADR (no UI): standard done still applies (tests first, mutation with the hand list first).
4. **Memory:** iptv-zod-protocol-gotchas, iptv-crypto-gotchas, iptv-web-backend-gotchas, iptv-legal-and-web-test-gotchas, iptv-data-layer-test-gotchas, iptv-tv-bundle-polyfills, iptv-relay-overlap-ci, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-lg-tv-devmode, iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `0e9c2e0` (RELAY tick 69f2 and 69f, leg 214's row), `04246b8` (PR #250's merge), `9b930a5` (69f2).
   - `origin/main` is `04246b8`; `origin/relay/iptv-20261101-214120` is `9b930a5` (an ancestor of `04246b8`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. The LG has leg 200's 68d1 build; 68d2 through 69f2 on a TV are unchecked; an HLS archive (66g) is left. Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box, 68g, My teams and the city picker with the own keyboard, Home's "Coming up for you", Settings › "Prayer times" with an alert (Pause and Mute: 69g), the Hijri date in the header, and 69d's mute (`__LABLO_TEST__.mute(true)` answers `'device'`; always end with the TV's mute as Lablo found it).
   - Otherwise go on.
3. **Step 70a: refine against the code, then build** (standard done; no UI, so no e2e or text-fit unless a screen changes; "Data that crosses our server": a no-plaintext test for any new row). Write the refinement into RELAY 70a first.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `04246b8..HEAD` (grep the added lines for password/secret/token/key patterns, emails, private IPs; `git add -N` new files, then `pnpm exec vitest run test/rights-names.test.ts`);
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`). A known flake (memory iptv-ci-media-ffmpeg-apt; the text-fit resumed-player Back flake): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head**; tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `0e9c2e0` (RELAY tick 69f2/69f, leg 214's row), on `04246b8` (PR #250's merge), on `9b930a5` (69f2), on `05e87dd` (leg 213's handover).
  - The remote branch is at `9b930a5`; `origin/main` is at `04246b8`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 214 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 214's build of 69f2 (`9b930a5`'s app);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media` (the generated media: `LABLO_E2E_MEDIA=1` specs run locally), `.cache/engines`;
  - `artifacts/`:
    - leg 214: `mutate69f2.py` (61 unit + 11 e2e, `check` mode), `mutate69f2-{unit,e2e}.log`, `build69f2.log`, `test69f2.log`, `lint69f2.log`, `e2e69f2-*.log` (`-textfit.log`); shots `artifacts/screenshots/hijri-*.png`;
    - leg 213: `mutate69f1.py`, `polar213.ts`, the header's measures in `e2e69f1-measure*.log`; leg 212: `mutate69e2b.py`; leg 209: `size69e.mjs`, `size69e1.mjs`; leg 208: `babel-polys69d.ts` (the per-file core-js probe); leg 206: `escape_lines.py`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/`); the earlier runners (`mutate63a.py` is the base).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container left running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–214 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 214):**
  - on CI: PR #250 9/9 on the first run (engines 9m55s, media 15m16s, e2e 12m24s and 13m11s, throttled 2m22s, lint 1m47s, unit 2m24s, web 3m1s; the web job ran `backup-api.spec.ts` with the `hijri` round trip), merged as `04246b8`;
  - locally: `e2e/hijri.spec.ts` 2/2 three times (en, ar; about 15 s each), the prayer-settings, prayer-alerts and ramadan specs 7/7, the text-fit walk 4/4, full `pnpm test` (417 files, 11,416 passed), `pnpm lint`, `pnpm typecheck`, `build:tv` (main.js 479.2 of 500 KB on Tizen, 463.6 on webOS; settings.js 184.4 of 200; ar.js 62.5), the per-file probe (no new core-js module), mutation 72/72; the shots looked at (the English header "14 Ramadan 1448" by "2:00 PM"; the Arabic header at Larger text «29 جمادى الآخرة 1448» by the clock; the Arabic bar at Larger text with «الإفطار بعد 4 س 15 د» and «1 رمضان 1448»; the Arabic page's three rows).
- **Not verified:**
  - **69e2a through 69f2 on a TV** (and 68d2–69e1w): no TV answered. 69g: Pause and Mute on both TVs, Voice Guide's rule on the Samsung (`device` mute), the native read.
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`).
  - The prayer times against an authority's table; Ramadan 1448's dates against the official Umm al-Qura calendar (the table is ICU's, matching van Gent for 1440–1450).
  - **69d on the TVs:** `tizen.tvaudiocontrol` on the 2020 Samsung, the hide/show restore, the LG's `<video>.muted` (69g).
  - **A native read** of 69f2's 20 strings (the month names: «ربيع الآخر», «جمادى الآخرة»; «التاريخ الهجري», «مفعّل»/«متوقف», «اليوم {date}. يظهر بجانب الساعة عند تفعيله», «تعديل التاريخ الهجري», «متأخر يومًا»/«متقدم يومًا», «إن كان بلدك يبدأ الشهر قبل أم القرى أو بعدها بيوم», «مواقيت الصلاة في مدينتك، والتاريخ الهجري»), 69f1's two, 69e1's 37, 69e2a's 14, 69e2b's six, 69c2's four, the GeoNames credit, leg 206's names: Omar's list.
  - Leg 205's list still stands (official Umm al-Qura calendar, MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, the Samsung halves of 66g, 67e, 68g, an HLS archive on the LG, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **main.js is at 479.2 of 500 KB (96%) on Tizen.** 69f2 cost +2.6 KB (code plus 20 English strings; no polyfill). Next levers: the pairing screen as a lazy file (10.7 KB, left out of 61d).
- **`i18n.number` groups thousands** ("1,448"): a year goes through `shapeDigits(String(year), i18n.locale.digits)`. A string argument to `t()` is isolated with bidi marks (e2e strips them with `stripIsolates`).
- **An Arabic catalog message of placeholders only fails `catalogs.test.ts`:** put the whole pattern in each key ("{day} رمضان {year}"), not a shared "{day} {month} {year}".
- **Making a helper's argument required** (`prayerDayTimes(doc, day, adjust)`) let the typecheck find every caller; tests were updated by a balanced-parens script (`$CLAUDE_JOB_DIR` is gone; the method: insert `, 0` before each call's closing paren).
- **Shrinking a zone clamps the focus to its new last row:** the prayer page losing its city with the focus on row 3 now lands on row 2 (the adjust).
- **A Playwright `textContent()` on a test id that never appears waits for the test's timeout:** a mutant removing it is killed only after ~240 s (still a kill).
- **The Bash tool turned `\\/` and `\\n` in a quoted heredoc into `\/` and a real newline twice again:** write every patch script with the Write tool.
- **`git status` while a mutation run is in the background shows the current mutant:** never commit or edit sources until the runner prints `DONE`.

**Leg 213, still true:**
- **The live header is full at Larger text.** Middle slot about 430–450 px in English, about 312 px in Arabic (288 with a two-digit-hour clock); the header is 56 px high. The countdown and now the Hijri date take the meta line's place; size candidates in place (`page.evaluate`: set `textContent`, read `scrollWidth`).
- **The text-fit walk runs on the real clock and the mock's real guide**, so a date-bound state gets its own `misfits` check at both sizes in its spec.
- **Several pinned dates in one e2e test:** `page.clock.install({ time })` once (after onboarding), then `page.clock.setSystemTime(time)` + `page.goto(...)`; `fastForward` within one.
- **`writeProfile(page, { player: { options } })` replaces the whole `player` field** (`player.last` too). `options.preview: 'off'` keeps the list from playing; `largeText: 'on'` is Larger text.
- **Wait for `movies-screen` `data-status=ready` and `data-pending=0`** before OK on `movies/grid/0`.
- **A property named `at`** makes Babel add `es.array.at` to the file: name new fields otherwise (`due`).

**Leg 212 and older, still true:**
- **A pinned page clock and live media don't mix** (FROZEN after a jump over 6 s); wait in real time for alerts over live.
- **A new app call to a luna-backed `Platform` method** needs its ACG group in `platforms/webos/appinfo.json`.
- **Chromium's `Intl` time uses a plain space before AM/PM:** cards use a no-break space.
- **The text-fit resumed-player Back flake** comes back on CI now and then: `rerun --failed`.
- **A virtual list draws only its rows in view.** **A pinned e2e clock reaches a prayer by `page.clock.fastForward`.** **Arabic minutes in e2e:** 10 «10 دقائق», 15 «15 دقيقةً».
- **`git merge --ff-only origin/main` fails when a local commit sits on the pushed head:** `git rebase origin/main`.
- **Constants interpolated into `WALK_EXPRESSION`'s template must be declared above it;** a new `describeState` field needs a `typeof` guard. **The local engines self-test takes about 13 minutes.**
- **A Settings page that opens main's city picker host binds its rows to its own screen.** **A new Settings row moves** `guides-state.test.ts` and `parental-view.test.ts`. **The text-fit walk loops over `SETTINGS_ITEMS`.**
- **Mutation runner `check` mode** counts each pattern once; a "killed" with every test passing died by an unhandled error (grep `killed` lines without `failed`); always run an unmutated control for a fast e2e kill.
- **Write, Edit and the Bash command text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **The app's own keyboard takes no Arabic from `page.keyboard.type`.** **Arabic catalog strings have no Latin letters.** **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **A new `__LABLO_TEST__` member goes in** `test-hook.ts`, `env.d.ts`, `e2e/lablo-test.d.ts`. **Run vitest from the repo root.**
- **settings.js can import main-side modules free; main must never import a settings.js or cities.js module** (types only).
- **Settings has 16 rows** ("Prayer times" row 6). **The prayer page's rows:** 0 city, 1 method, 2 Asr, 3 far north, 4 Fajr … 9 Isha, 10 Hijri date, 11 its adjust; with no city: 0 city, 1 Hijri date, 2 adjust. A prayer's page: 0 "Move the time", 1 "Alert", 2 "For".
- **The mock's `lablo.test1` feeds two live channels** (101, 112); 101 has seven days of archive.
- **A preview starts 600 ms after any rest on the live list.** **`--project=throttled` needs `--no-deps`.** **A test naming a constant the code doesn't export yet can hang vitest:** stubs first.
- **CI scope:** `apps/tv/src/player`, `apps/tv/src/prayer` or `packages/player` run engines and media; `e2e/` runs every e2e job; `packages/data`/`packages/core` or `pnpm-lock.yaml` run all 9.
- **Main-safe code at Chromium 68:** avoid `JSON.stringify` (+4.9 KB), a `Uint8Array` value, core's `search.ts`/`normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, CSS `min()`/`max()`, `Intl.DisplayNames`. Free: as leg 207's list (`trim`, `split`/`join`, regex `.test`, `for…of`, spreads, `async`, `Object.values/entries/keys`, `padStart`, `Map`, `Set`, Preact signals, `Math`, `Date.UTC`).
- **The root tsconfig checks `test/` and `e2e/` without JSX;** a module they import must not import `@lablo/ui`. **A new screen that paints text awaits `loadLanguage(lang)` first.**

**Driving the TVs:** `performance.memory` is a coarse bucket (exact heap: `node artifacts/21L-tools/heap.mjs 9998 --gc`); the LG's video is on its own plane; `ares-inspect` drops after 25 min to 2 h; keys and shots via `pnpm tv keys|shot|eval --webos`, RW/FF via `artifacts/lg-drive.ts`; mute Lablo after every launch (`artifacts/21L-tools/mute.js`); end `ares-inspect`, `pnpm mock`, `next start` by pid.

**Build and CSS:** after VirtualList, ListRow, row or tile CSS or list width changes run `pnpm verify:engines --self-test --engine chrome68` before CI. **Budgets now:** Tizen main.js 479.2 of 500 KB (webOS 463.6); settings.js 184.4 of 200; ar.js 62.5; cities.js 114.0; workers: query 117.3, pair 107.0, backup 103.7, config 102.3, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150). A new lazy file needs its `APP_LAZY` line, its loader in main and a loading screen id. Never set ms budgets from this PC.

**CI and GitHub:** PRIVATE except during CI (public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call). CI runs on pull requests only. One background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file 2>&1; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back. `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` when `gh run view --log` is empty. No branch protection on main.

**The shell on this PC:** heavy work one at a time; `--workers=2` for e2e. **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Docker paths: `MSYS_NO_PATHCONV=1`. Python: `newline=""`, `python -X utf8`, patch scripts by the Write tool, `&&` between dependent commands. No `jq` (`gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: `read -t N < /dev/zero`. Downloads in the job's tmp folder, each in its own empty directory; Python on them with `-I`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`. `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only. No team, league or broadcaster names. Third-party data needs its licence notice beside it and, when it ships, in the app (`GEONAMES_CREDIT`).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e, 68g and 69g are `[needs TV]`.

## Open decisions and gates
- **Jerusalem in the city list (Omar's call; not blocking):** 1. leave it out (today); 2. «القدس» / "Jerusalem" under Palestine (East Jerusalem's coordinates); 3. under Israel (GeoNames' own row). A hand entry in `tools/cities/src/hand.ts` plus `pnpm cities` adds it either way.
- **Leg 214's calls (reversible, none blocking):** the Hijri settings as their own profile field (the date needs no city); the header's date in the meta line's place (the countdown wins in Ramadan; the rail's chip keeps the group and count); the date follows the civil day (midnight), not sunset; the adjust's words "1 day behind / Umm al-Qura / 1 day ahead"; English month names with ASCII apostrophes ("Rabi' al-Awwal", "Sha'ban", "Dhu al-Qa'dah"), Arabic as Umm al-Qura writes them; no "AH" / «هـ» suffix (room); the two rows shown before a city is chosen.
- **Leg 213's calls:** the countdown in the meta line's place; Suhoor «الإمساك بعد …» (native read); no off switch for the countdowns.
- **Legs 199–212's calls:** as listed in RELAY's rows.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though all their sub-steps are done (not touched); step 69 stays open for 69g.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (now 96%).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76; 70a writes `docs/store/payments-questions.md` for them. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake.

## Checks for Omar
1. **Jerusalem (decision above):** answer 1, 2 or 3.
2. **69f2, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (no city needed): the city's row, "Hijri date" (Off; its line "Today 20 Jumada al-Akhirah 1448…" on 30 November 2026) and "Adjust the Hijri date" (Umm al-Qura). OK on "Hijri date": On. Back twice to the live list: today's Hijri date by the clock where "All channels · 11 channels" was; OK on channel 1: the date before the clock on the info bar. Back to the page, "Adjust the Hijri date" RIGHT: "1 day ahead" (the line above shows tomorrow's date); LEFT twice: "1 day behind". With a city in Ramadan (the PC's clock on 22 February 2027): the header shows the countdown instead, the bar both. `?locale=ar-SA`: «التاريخ الهجري», «20 جمادى الآخرة 1448». Without changing dates: `pnpm exec playwright test e2e/hijri.spec.ts --project=chromium`, then `artifacts/screenshots/hijri-*.png`.
3. **69f1, press these keys** (the PC's clock on 22 February 2027, 14:00, Riyadh's zone): Settings › "Prayer times" → Makkah; the header says "Iftar in 4 h 2x min"; the info bar says it before the clock; after Maghrib "Suhoor ends in …"; `?locale=ar-SA`. Or `pnpm exec playwright test e2e/ramadan.spec.ts --project=chromium`.
4. **69e2b, press these keys:** as in RELAY 69e2b's "Built in leg 212" (Pause and Mute at a prayer over a film and channel 1). Or `LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/prayer-media.spec.ts --project=playback-media`.
5. **69e2a, 69e1, 69e1w, 69d, 69c2, 69a–69c1, 68f:** as in RELAY's "Built in" blocks and leg 213's list (unchanged).
6. **Native read (Arabic):** 69f2's 20 strings (listed under "Not verified"), 69f1's «الإفطار بعد 2 س 14 د» and «الإمساك بعد 45 د» (is «الإمساك» right when it counts to Fajr, or «الفجر بعد …»?), and the earlier lists in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`, `hijri.*`, `ramadan.*`).
7. **Earlier "press these keys"** for 68e2 back to 66c: as in leg 205's list (RELAY rows 184–205).
8. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
9. **On the real TVs:** 69e2b's Pause and Mute and 69d's mute (69g); the countdowns and the Hijri date on a TV; the Samsung halves of 66g, 67e, 68g; 68d2–69f2 and the picker on a TV; an HLS archive on the LG; the LG's 2 h soak; the Samsung's 39s7 inflow rule, step 21's zaps and soak, step 58's Larger text; Audio Guidance (step 86).
10. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`; the Arabic texts' native read (RELAY rows for 64b through 69f2). **LG's ACG:** the app's manifest lists `settings.query` beside `deviceinfo.query`.
11. **Release:** `pnpm release:check --no-build`.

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
