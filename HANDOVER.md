# Lablo IPTV: relay leg 185 opening prompt (written by leg 184, 2026-11-29)

You are leg 185 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–183** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a and 66b. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 270 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 183** did 66a (the mock's archive stops at now; the `catchup-lag` fault; PR #218 `729848c`) and 66b (`inArchive` holds a programme on air; `askedOnAir`, `LIVE_EDGE_MS` = 2 min and `onward` at a start over's archive end; PR #219 `79ec15a`).
- **Leg 184 (this one) refined and did 66c, start over in the UI** (PR #220, merged as `672c9aa`; tick `f83b057`). TV app code only: no deploy, no migration.
  - **Refined first** (the block "Refined in leg 184" under 66c in RELAY.md). Measured in the app with a temporary spec (deleted, never committed): the info bar's row of six leaves **80 px** in English and **70 px** with Larger text, and "Start over" needs 234 and 225. Icon-only doesn't fit either.
  - **The live info bar's "Start over":**
    - the seventh action, last (`START_OVER_ACTION` = 6, `PlayerAction` `'startOver'`): the six keep their indices, so no e2e path moved;
    - drawn at the **end of the programme's line** (the "now" line, 72 px tall with it), not in the row. RIGHT past the pencil reaches it (LEFT in Arabic);
    - it shows only while the bar's channel plays **live** and its programme on air can start over. main.tsx gives `startOver(row)` (the list's now/next through `startOverProgramme` in `catchup.ts`: on air at now and `canWatchFromStart`) and `listed` (a `computed` over `live.version` and `live.clock`);
    - an `effect` in `player-state.ts` keeps `actions` and the actions zone's count (7 or 6) in step with the bar's row (a waiting zap's too), live or catch-up, and `listed`. The focus on the slot falls back to the pencil when it goes;
    - OK plays the programme from the archive on the bar's channel (`go(target.value, startOverNow())`), so 66b's live edge takes over at the archive's end. The catch-up's bar has no slot; it comes back when the play goes live.
  - **The guide's cell on air:** on a channel whose archive holds the programme (`inArchive`; `daysOf` is null in a guide given no `catchup`), OK opens `guide/now-menu.ts` + `NowMenu.tsx` (screen **`guide-now`**, zone `actions`): the title, channel and times, then **"Watch live"** (focused) and **"Start over"**. Back closes it on the same cell. No catch-up, no programme, or a placeholder cell (programmes not read yet) plays at once. `rowOf`, `playOn` and `fromArchive` are shared with the details' buttons. `LiveApp.tsx` paints the guide for `NOW_SCREEN` too.
  - **Strings:** `player.startOver` (en "Start over", ar "ابدأ من البداية"); the menu's "Watch live" reuses `player.watchLive`.
  - **Tests:** `catchup.test.ts` +2, `player-state.test.ts` +7, `guide-state.test.ts` +6; e2e `e2e/live-start-over.spec.ts` (en, ar); `guide.spec.ts` and `clock-guide-key.spec.ts` go through the menu on 101; text-fit: `look('guide-now-menu')` and the slot expected before `look('player')`. Mutation 21/21 (`artifacts/mutate66c.py`).
  - main.js Tizen **430.8 KB** (+2.3), webOS 417.0.
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **OK on the guide's cell on air of a catch-up channel no longer plays at once:** it opens the menu, one more OK to watch live. Any flow (a test, the TV walk, a user habit) that pressed OK once to play from the guide now lands in the menu. Before the guide's programmes are read the cell is a placeholder and still plays at once, so behaviour depends on timing.
  2. **The player's actions zone now changes size while open** (6 ↔ 7), driven by an `effect` over signals and the app's `listed`. A new caller that caches the bar's button count, or a new zone neighbour of `actions`, must expect it.
  3. **The info bar is taller on catch-up channels** (the now line grows to 72 px with the button). The text-fit walk is clean at both sizes in en and ar; the TVs haven't shown it.
- **Next: step 66d** (pause on live). Refine first, then build under "Standard done".

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 66** (phase 13): its "Refine first against" list, leg 183's "Refined" block (its "66d/66e, e2e and text-fit" bullets say where pause's e2e goes), 66c's "Refined in leg 184" block, and the 66d/66e/66f lines;
   - the last progress rows (legs 183 and 184).
2. **docs/PLAN-2.md §6.5**; architecture.md "Built in step 25d", "Built in step 66b" and "Built in step 66c".
3. **66d's files:**
   - `apps/tv/src/player/player-state.ts`: `togglePause` (:1040), `onIntent`'s `PLAY_PAUSE` (:1415, today only `archived`), `seekBar`, `playRow`, `go`, `startOverNow`, the slot's `effect` (just before the returned API), `armInfo` (the bar stays up while `paused`);
   - `packages/player/src/controller.ts`: `pause()` (:531), **`KEEPS_SCREENSAVER_AWAY` (:191) has no `'paused'`**: 66d needs the screensaver kept away while a live pause with catch-up holds the picture;
   - `apps/tv/src/player/PlayerScreen.tsx`: `SeekBar`'s paused badge, the now line (66c's slot sits there);
   - `apps/tv/src/player/catchup.ts`: `catchupRequest`'s `fromMs`, `startOverProgramme`;
   - e2e: `player-media.spec.ts` (25a's catch-up pause, `LABLO_E2E_MEDIA=1`), `player.spec.ts`, `live-start-over.spec.ts`, `text-fit.spec.ts` (the walk's player step).
4. **Memory:** iptv-ui-test-gotchas (leg 184: LiveApp's screen gate, settle the guide before OK, effect/zone lessons), iptv-text-fit-check (leg 184: the bar's row is full), iptv-mock-provider-gotchas (leg 183: on air needs NOW + 10 min; channels without archive 104, 107–111), iptv-playwright-chromium-media, iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-tv-bundle-polyfills, mutation-script-windows.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `f83b057` (tick 66c) and `672c9aa` (PR #220's merge).
   - origin/main is `672c9aa`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 66d: refine first** (write a "Refined in leg 185" block into 66d):
   - **with catch-up:** PLAY_PAUSE on live pauses the engine (the picture holds), keeps the screensaver away, and remembers the pause minute; resume plays the archive from that minute (`catchupRequest(row, programme, fromMs)`, the programme being the one on air at the pause minute), shows "N min behind live", and leaves 66b's `onward` to bring it back live at the archive's end;
   - **without catch-up** (104 in e2e): a plain pause; resume reopens live with a hint (a new string, en and ar);
   - decide where "behind live" shows (the archive line or the seek bar) and whether 66d or 66e owns "Go live": 66e needs room in the bar too, and **the row has none** (leg 184's numbers; "Picture: Stretch" already runs into the padding with Larger text in English);
   - what happens to 66c's slot while paused on live (live still, or the slot hidden as in a catch-up);
   - which screensaver path: the controller's `KEEPS_SCREENSAVER_AWAY`, or the player state asking for it.
3. **Build 66d** under "Standard done":
   - failing tests first, *run* before the code;
   - the mutant list written first (copy `artifacts/mutate66c.py`'s shape: the runner `mutate63a.py` through importlib);
   - e2e: the requests in a plain e2e (resume after N minutes asks the archive for the pause minute; 104's resume asks live), the picture in `player-media.spec.ts` (`LABLO_E2E_MEDIA=1`, CI's media job);
   - text-fit: a `look('player-behind')` after a pause, both sizes;
   - a "press these keys" list for Omar.
4. **CI and merge** per memory iptv-repo-public-lablo:
   - a secrets scan of `672c9aa..HEAD`, then make the repo public, wait about 30 s, push, `gh pr create`;
   - wait about 20 s, then one background watcher;
   - merge on green (a merge commit, branch kept), and make the repo private again at once;
   - wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the row, commit.
5. **Then 66e** if the leg is light; otherwise write leg 186's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `672c9aa`. Local, then pushed with the handover: `f83b057` (tick 66c), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 184 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next`: leg 182's build, made with the made-up production names, so its `/p` policy names a made-up R2 origin. A local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first;
  - `dist/`: **leg 184's build of 66c**;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py` to `mutate66c.py`;
    - the logs `mutate66c-unit.log`, `verify66c-test.log`, `e2e66c.log` (the full local e2e: 270/273 before the clock-guide-key fix), `build66c.log`, `measure66c-en-US.json` / `measure66c-ar-SA.json` (the bar's widths);
    - the 21L tools, `artifacts/probe61c/`, the r2 and test-stream samples, screenshots (`live-start-over-*.png`, `text-fit/*-guide-now-menu.png`).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped (`pnpm web:stand-ins` starts them).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 184):**
  - **PR #220:** CI 9/9 green on the first run (engines chrome68 9m22s, media 13m50s, e2e 10m10s and 9m26s).
  - **Locally:** lint and typecheck; `pnpm test` 10,014 passed (385 files); the full chromium e2e 270/273, then the 3 clock-guide-key runs passed once the spec waits for the guide; the text-fit walk 4/4 clean with the new look; `build:tv` within every budget; mutation 21/21.
  - **Tests were written first and seen failing** before the code: 7 failures, and guide-state.test.ts not loading.
  - **Looked at:** the bar and the menu in en and ar, both text sizes (screenshots).
- **Not verified:**
  - **Start over on a real picture:** the desktop never plays the mock's placeholder streams, so no start over has reached its archive's end in e2e; 66b's live edge is checked against the fake controller only. The media job plays catch-up, not a start over.
  - **Real providers:** how far behind their archives of a programme on air run (PLAN-2's risk), and whether an archive past now is cut, grows, or is refused.
  - **On the TVs:** everything since step 61 (the Chromium 68 build, ar.js, the speed test, the funnel sends); 66c's bar and menu; step 66g's start over, pause and rewind, with step 41's catch-up list.
  - **Against the real services (step 34):** the adapters and pings against R2 and Upstash, R2's `NoSuchBucket` body, the CORS file as wrangler reads it, a phone's upload through R2's CORS.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **The info bar's row is full** (80 px left in English, 70 px with Larger text). "Picture: Stretch" already runs about 11 px into the bar's end padding in English with Larger text; the text-fit walk reads "Fit", and the padding is inside the bar's painted box, so nothing flags it. 66e must find room for "Go live" and should add a look with Stretch.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists** (`GUIDE_SCREEN`, `DETAILS_SCREEN`, `NOW_SCREEN`). A new dialog over the guide must join that gate, or the focus moves to it while nothing paints.
- **OK on the guide's cell on air before its programmes are read plays at once** (a placeholder). An e2e that expects the menu needs `settled(page.getByTestId('guide-screen'))` first.
- **Equivalent guards:** an unchanged signal write, or `screen.update(zone)` with the same count, notifies no one. A "same value, skip" guard there is an equivalent mutant: drop it rather than keep it.
- **An `effect`'s dispose** is testable with a `computed` whose evaluations are counted: a computed is evaluated only while something subscribes.
- **Measuring layout:** a temporary spec that clones a button, sets candidate labels and reads `getBoundingClientRect` answers "does it fit" in seconds. Delete it after.
- **`KEEPS_SCREENSAVER_AWAY`** in the controller has no `'paused'`: a paused catch-up today lets the screensaver come.

**Older, still true:**
- **The mock's archives stop at now** (66a). For a programme on air in a unit test, the pinned NOW (12:00) starts a new slot on every channel: use `mock({ now: () => NOW + 10 * MINUTE })`. The placeholder archive's label ends with 0xFF padding: match `dur=60(?!\d)`. e2e on the real clock (`now: () => Date.now()`) is fine; compare a start with the programme on air just before and just after the key, in case a boundary passes.
- **`FakeController.set` tells listeners on every call**, the same state twice included. A "schedule once" guard looks equivalent to mutation until a test sends the state twice, then closes and checks `clock.pending()` is 0.
- **A status handler that starts a play** does it from a 0 ms timer (`timers.set(fn, 0)`), cleared in `cancelSeek`, not inside the controller's callback.
- **A check shows `pending | 0` while its job is `in_progress`.** Read the run's jobs (`gh api …/actions/runs/<id>/jobs`) before calling it queued.
- **CI scope:** a mock-only change runs media and skips engines; an `apps/tv/src/player` change runs engines (chrome68) and media.
- **The Arabic catalog test refuses Latin letters** ("HD" and "4K" fail): use Arabic words, or pass Latin text as an argument.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits. An e2e reading a number strips everything but digits and the point.
- **Don't read a page's line order right after it opens;** wait for a line with a positive match.
- **Fake timers beside a listening server:** `vi.getTimerCount()` counts the server's keep-alive timers; test a body's timers in a file of its own.
- **Mutation:**
  - a test that computes with a constant can't kill a changed constant: pin the numbers;
  - a fast e2e kill needs an unmutated control run;
  - equivalent mutants hide in guards;
  - never wrap a mutation script in an outer `timeout`;
  - web mutants that only an e2e catches need `build:web` in their command.
- **`next.config.ts` can import a relative TS module** (keep it import-free); `headers()` runs at build and lands in `.next/routes-manifest.json`. CI's production env names go in the web job's build step only.
- **A route module's module-level state persists across tests in one file:** `vi.resetModules()`, then `await import(route)`.
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date; 0 gives an expired doc.
- **Python patch scripts:** write them with the Write tool into the job's tmp, use `newline=""`, run with `python -X utf8`. Heredoc patches break on TS template literals, `\n` and quotes (it happened again this leg).
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed** (`crypto-vectors.spec.ts`, `tv-bundle.spec.ts` read `dist/`). Never build while an e2e runs.
- **`search-throttled` can flake on CI:** rerun once.
- **A calibrated budget must sit below CI's 3× too** (memory timing-budgets-calibrated).
- **`gh pr merge` can get a GraphQL 500 and not merge.** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works. (It merged first time this leg.)
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`.
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Math.floor`, Preact `effect`/`computed`.
  - Write ES2019, with UI text from the catalogs. (`apps/web` runs on Node: none of this applies there.)
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs.
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone before blaming a change.
- **TS 5.7+ `Uint8Array<ArrayBufferLike>` isn't a `BodyInit`:** cast `as Uint8Array<ArrayBuffer>`.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI. (66c's CSS was the player bar's now line, not a list row; CI's engines job passed.)
- **Budgets now:**
  - Tizen main.js 430.8 of 500 KB (webOS 417.0);
  - settings.js 156.0 of 200;
  - ar.js 51.5 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job. `packages/player/src/`, the data layer and `apps/mock-provider` run the media job; an `apps/tv`-only change skips media but runs engines when the player or boot code changes. An `apps/web` change runs the web job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only. A push to the branch with no PR open needs no flip.
- **CI waits:**
  - one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - or bounded foreground loops of 12 × 45 s;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending.
  - CI has 9 checks, about 13–14 min. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`. Use `gh run rerun <run> --failed` once the whole run is done.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e (the full chromium project takes about 11 min locally); check free memory first (8.3 GB free this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value (made-up strings like `lablo-ci-not-a-secret` are fine).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Step 66g is `[needs TV]`: legs skip it when no TV answers.

## Open decisions and gates
- **Where "Start over" sits** (66c, leg 184's call, reversible): at the end of the programme's line, because the row is full. Omar can ask for another place (for example, Favourites as an icon-only star to free the row). Not blocking.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). It isn't blocking. Omar can ask for it.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route, the TV's telemetry and diag too). The relay chose it for pairing's sake. Omar can ask for fail-open on telemetry only. Not blocking.
- **Preview deployments at step 34:** whether previews get their own database or none. Step 34's call.
- **Start over's live edge** (66b): 2 minutes (`LIVE_EDGE_MS`), and a play of under a minute goes live. Constants; Omar can change them. Not blocking.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **Press these keys for 66c** (`pnpm mock` and `pnpm dev`, add the mock's Xtream login as onboarding offers it; Arabic with `?locale=ar-SA`, where LEFT replaces RIGHT):
   - on the live list, OK on "Lablo Test 1 SMPTE": the info bar shows **"Start over"** at the end of the programme's line; RIGHT six times moves past the pencil onto it; OK plays the programme from its start (the bar shows the seek bar and the programme's day and times, and "Start over" is gone);
   - Back, then OK on "Lablo Test FR - Mire" (no catch-up): no "Start over"; RIGHT stops at the pencil;
   - the header's "Guide", OK on the first row's programme on air: a small menu, **"Watch live"** (focused) and **"Start over"**; Back closes it; OK, RIGHT, OK plays from the start; OK, OK plays live;
   - in the guide on "Lablo Test FR - Mire" (third row), OK on the programme on air plays at once.
2. **66a (nothing on screen):** run `pnpm mock --scenario catchup-lag`. In another terminal, `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` (epoch s) two minutes before now. A start one minute ago answers `404 Not in the archive yet`.
3. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files; `pnpm build:web`, then `pnpm --filter @lablo/web start`, and http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`. After step 34: the runbook web.md "Deploying" checklist, top to bottom.
4. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
5. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows "Checking…", "Measuring…" with a bar, then a speed and "Fast enough for 4K"; with `?kbps=1000` on the file's link, about 8 s of bar, then "Too slow for smooth video".
6. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query: `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
7. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
8. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
9. **The Chromium 68 build, ar.js, the speed line and 66c on the real TVs:** install today's main on the LG and the Samsung; open live, the guide (OK on a cell on air of a catch-up channel), Settings and the player once; switch to Arabic. A leg does it when a TV answers by itself.
10. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
11. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
12. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
13. **Audio Guidance** on an LG that offers it (part of step 86).
14. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read, including 64b's speed words and 66c's "ابدأ من البداية".
15. **Release:** `pnpm release:check --no-build`.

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
  - Candidates:
    - 61, the repo's visibility rule;
    - 62, the text-fit check as the gate for any new screen or row;
    - 63, row or list CSS changes run `pnpm verify:engines --self-test` before CI;
    - 64, a screen that paints text awaits `loadLanguage` first (step 61d);
    - 65, a new overlay root over the app waits while the gate shows and goes into the text-fit walk (step 62a);
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–184 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
