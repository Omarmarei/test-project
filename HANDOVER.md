# Lablo IPTV: relay leg 186 opening prompt (written by leg 185, 2026-11-29)

You are leg 186 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–184** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a, 66b and 66c. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 285 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 184** did 66c, start over in the UI (PR #220 as `672c9aa`): "Start over" at the end of the info bar's programme line (`START_OVER_ACTION` 6), the guide's cell-on-air menu ("Watch live" / "Start over").
- **Leg 185 (this one) refined and did 66d, pause on live** (PR #221, merged as `a5d2478`; tick `16fd9ec`). TV app code only: no deploy, no migration.
  - **Refined first** (the block "Refined in leg 185" under 66d in RELAY.md):
    - **The screensaver comes while paused, as before.** This overrides PLAN-2 §6.5's "The screensaver stays away while paused". Samsung's "Setting Screensaver" guide says "To be published on Samsung Apps TV, your application must enable and disable the screensaver appropriately", and its video checklist's VI-GP-08 pauses a video and waits for the screensaver. The controller's `KEEPS_SCREENSAVER_AWAY` already had no `paused`: no code changed; a controller test pins it for a live pause.
  - **PLAY_PAUSE on live "holds" the channel** (`player-state.ts`'s `pauseLive`): a channel playing live with a picture (`playing`/`buffering`, no zap waiting) pauses the engine on its picture and keeps the pause time (`held`). OK keeps its meaning on live. No picture: nothing, as before.
    - **With catch-up:** main.tsx's `heldProgramme(row, at)` (`catchup.ts`: of the list's now/next, the programme on air at the pause time, when the channel's URL can carry catch-up) makes the bar show that programme as a paused catch-up at the pause time, with no new stream: `archive` set, the seek bar focused with "Paused". The position stays at the pause time (`streamAt` skips a held stream). **Resume** (PLAY_PAUSE, or OK on the seek bar, through `togglePause`) plays the programme from the archive from the pause minute (`resumeHeld` → `playRow(index, programme, minute)`). 66b's `askedOnAir`/`onward` take over at the archive's end. The seek keys while held are the catch-up's, by URL (`applySeek` skips the in-stream seek for a held stream); FF past now goes live.
    - **Without catch-up:** a plain pause; the bar's head shows a "Paused" badge (`player-paused`). Resume plays the channel live again (a new play) and the hint `player.liveAgain` ("This channel has no catch-up: back to live", `player-live-again`) shows above the bar for `INFO_MS`.
    - **The hold ends** with any play (`playRow` clears `held` and the hint) and when the controller leaves `paused` by itself (`onStatus` → `release`): the app's return reopens the stream live; a failure shows the error card, whose "Try again" plays live.
  - **"Behind live":** a new `behind` signal (whole minutes, at least 1, from the position or a waiting seek's target to now) while a catch-up is a hold or was asked for on air (`askedOnAir`: a start over, a resume, their play-ons); `null` live, in a movie, in a programme gone by, or for a seek past now. The seek bar's end shows `player.behind` ("12 min behind live"; Arabic in its six plural forms) in place of "Aired at"; `data-behind` on `player-seek`.
  - **Tests:** written first and run failing (9 failures): `catchup.test.ts` +2, `player-state.test.ts` +7 (and 25d's "live, the catch-up's keys do nothing" now presses FF and RW), `controller.test.ts` +1. **e2e** `player-media.spec.ts` (en, ar; `LABLO_E2E_MEDIA=1`, CI's media job): the hold on 101 (the `<video>` paused on its picture, "Paused", `data-behind` 1), resume after 12 s asks the mock's archive for the pause minute and the picture moves; on 110 the head's badge and the hint; `expectFits()` runs `misfits()` on both bars and the hint at both text sizes. **Text-fit walk:** "Start over" then `look('player-behind')`, 4/4 clean. **Mutation** 32/32 (`artifacts/mutate66d.py`).
  - **Found:** Chrome for Testing's native HLS **did not fire `ended` at the end of a resumed archive** in one of two runs (11 segments, continuous PTS). The controller's watchdog reconnected, the mock served the grown archive, and it played on, so 66b's live edge never ran. The e2e's wait for "live at the archive's end" was dropped; 66b's end stays unit-tested. Open for 66f and 66g.
  - main.js Tizen **432.3 KB** (+1.5), webOS 418.5.
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **PLAY_PAUSE on live now pauses** (it did nothing before). On a catch-up channel the bar turns into a paused catch-up, and resuming opens a new archive stream. Any flow that pressed PLAY_PAUSE on live (a TV walk, a habit) now pauses.
  2. **The screensaver comes during a live pause** (Samsung's rule), against PLAN-2's line. If a TV's screensaver hides the app (a `hidden` lifecycle event), the hold ends and the stream reopens live on return. Unverified on the TVs.
  3. **The seek bar's end reads "N min behind live" instead of "Aired at"** for 66c's start over and for resumes. A catch-up of a programme gone by keeps "Aired at".
- **Next: step 66e** (rewind on live, and "Go live"). Refine first, then build under "Standard done".

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 66** (phase 13): its "Refine first against" list, leg 183's "Refined" block (its "66d/66e, e2e and text-fit" bullets), 66c's "Refined in leg 184" block (the bar's measured room), 66d's "Refined in leg 185" block, and the 66e/66f lines;
   - the last progress rows (legs 184 and 185).
2. **docs/PLAN-2.md §6.5**; architecture.md "Built in step 25d", "Built in step 66b", "Built in step 66c" and "Built in step 66d".
3. **66e's files:**
   - `apps/tv/src/player/player-state.ts`:
     - `onIntent`: `FF`/`RW` return false when not `archived`; `LEFT`/`RIGHT` on live move the bar's focus, or show the bar when it is hidden;
     - `seekBy`, `applySeek` (its `live` branch is 25d's FF past now);
     - 66d's `pauseLive`/`resumeHeld`/`release`, `behind` (in `showPosition`), `askedOnAir`;
     - the start-over slot's `effect`;
   - `apps/tv/src/player/catchup.ts`: `heldProgramme` (now/next only), `seekStep`, `SEEK_STEP_MS`/`JUMP_STEP_MS`;
   - `main.tsx`: `programmeAt` (an async `DataEngine.nowNext` at a time: the previous programme when a rewind crosses into it), `heldProgramme`, `startOver`;
   - `PlayerScreen.tsx` (`SeekBar`, the now line with 66c's slot, `.player__actions`) and `player.css`;
   - e2e: `player-media.spec.ts` (66d's pause test is the model), `text-fit.spec.ts` (the walk's player step), `live-start-over.spec.ts` (the non-media pattern: the mock's archive answers recorded by an `onResponse` hook).
4. **Memory:**
   - iptv-text-fit-check (leg 184: the bar's row is full; leg 185: `expectFits` in player-media);
   - iptv-playwright-chromium-media (leg 185: native HLS and an archive's end; reading `trace.zip`);
   - iptv-ui-test-gotchas, iptv-mock-provider-gotchas (on air needs NOW + 10 min; channels without archive 104, 107–111);
   - iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-tv-bundle-polyfills, mutation-script-windows (wait for the runner's `DONE` line).

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `16fd9ec` (tick 66d) and `a5d2478` (PR #221's merge).
   - origin/main is `a5d2478`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 66e: refine first** (write a "Refined in leg 186" block into 66e):
   - **RW and LEFT on live** open catch-up at now minus one step. RW is FF's twin (`JUMP_STEP_MS`, 5 minutes); LEFT is `SEEK_STEP_MS`. Decide:
     - LEFT on live: today it moves the bar's focus when the bar is up and shows the bar when it is hidden. A catch-up's LEFT seeks only on the seek bar or with the bar hidden. The likely rule: LEFT rewinds only with the bar hidden; RW always.
     - The programme there: `heldProgramme`-style from the list's now/next when "now minus a step" is still in the programme on air. When it falls in the previous programme, use the async `programmeAt`, or clamp to the programme on air's start.
     - A held run of RW: one seek after the keys rest, as 25d's `seekBy` does. 66d's hold already gives the shape: a paused catch-up at a time with no new stream, then a URL play.
   - **FF past now and "Go live" return to live.** FF exists (25d's `seekLive`). "Go live" needs room, and **the bar's row has none**: 80 px left in English, 70 px with Larger text, and "Picture: Stretch" already runs about 11 px into the bar's end padding in English with Larger text. Candidates:
     - the seek bar's row, after "N min behind live" (a second item in the `seek` zone, or a slot as 66c's on the now line);
     - the archive line's end, as 66c's "Start over" sits on the now line.
     - 66e also fixes the Stretch overflow, with a text-fit look on Stretch.
   - **"The time behind live is shown":** 66d's `behind` covers holds, start overs and resumes. Decide whether a rewind that lands in the previous programme (gone by: `askedOnAir` false, so "Aired at") should show "behind live" too. That probably means keying `behind` off "came from live on this channel" rather than `askedOnAir`.
   - **66d's open items that touch 66e:** a resume or rewind reaching its programme's end shows 25d's end card ("The programme has ended"), not the next programme; decide whether 66e runs on into the next programme (`programmeAt`), or leave it to 66f.
3. **Build 66e** under "Standard done":
   - failing tests first, *run* before the code;
   - the mutant list written first (copy `artifacts/mutate66d.py`'s shape: the runner `mutate63a.py` through importlib);
   - e2e: the requests in a plain e2e (RW on live asks the archive for now minus a step: `X-Mock-Archive-Start`; "Go live" plays live), the picture in `player-media.spec.ts`;
   - text-fit: a look with "Go live", and one with "Picture: Stretch", both sizes;
   - a "press these keys" list for Omar.
4. **CI and merge** per memory iptv-repo-public-lablo:
   - a secrets scan of `a5d2478..HEAD`, then make the repo public, wait about 30 s, push, `gh pr create`;
   - wait about 20 s, then one background watcher;
   - merge on green (a merge commit, branch kept), and make the repo private again at once;
   - wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the row, commit.
5. **Then 66f** if the leg is light; otherwise write leg 187's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `a5d2478`. Then `16fd9ec` (tick 66d) and this handover's commit, both pushed to the branch.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 185 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next` (leg 182's build with made-up production names: a local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first);
  - `dist/`: **leg 185's build of 66d**;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py` to `mutate66d.py`;
    - the logs `mutate66d-unit.log`, `verify66d-test.log`, `build66d.log`, `e2e66d-media.log`, `e2e66d-related.log`, `textfit66d.log`;
    - screenshots `player-live-paused-{en,ar}.png`, `player-live-again-{en,ar}.png`, `text-fit/*-player-behind.png`;
    - the 21L tools, `artifacts/probe61c/`, the r2 and test-stream samples.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped (`pnpm web:stand-ins` starts them).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 185):**
  - **PR #221:** CI 9/9 green on the first run (engines chrome68 9m16s, media 13m19s, e2e 10m11s and 10m23s).
  - **Locally:**
    - lint and typecheck;
    - `pnpm test`: 10,032 passed (385 files);
    - the new media e2e 2/2 (en, ar), the text-fit walk 4/4;
    - live-start-over, guide-catchup-seek, player, movie-details and hello: 28/28;
    - `build:tv` within every budget; mutation 32/32.
  - **Tests were written first and seen failing** (9) before the code.
  - **Looked at:** the paused bar and the hint in en and ar; the `player-behind` look at Larger text in Arabic.
- **Not verified:**
  - **On the TVs:**
    - everything since step 61 (the Chromium 68 build, ar.js, the speed test, the funnel sends);
    - 66c's bar and menu;
    - 66d: the remotes' PLAY/PAUSE keys reaching `PLAY_PAUSE` on live; AVPlay's and webOS's pause holding a live picture; whether a TV's screensaver sends `hidden` (that would end a hold); whether each TV's player sends `ended` at an archive's end;
    - step 66g's whole list.
  - **Start over and resume on a real picture to the archive's end:** the desktop's native HLS stalled there once (above).
  - **Real providers:** how far behind their archives of a programme on air run (PLAN-2's risk); whether an archive past now is cut, grows, or is refused; how long they hold a paused live connection (66f).
  - **Against the real services (step 34):** the adapters and pings against R2 and Upstash, R2's `NoSuchBucket` body, the CORS file as wrangler reads it, a phone's upload through R2's CORS.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A pause needs a picture.** The non-media e2e and the text-fit walk never play the mock's placeholder streams, so a paused state is tested in `player-media.spec.ts` (`LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/player-media.spec.ts --project=playback-media -g "…"`). Its `expectFits(page, root)` checks the fit at both sizes by setting `data-large-text="on"` on `<html>` (fine for the player bar; lists also need `setRowScale`).
- **Native HLS on the desktop may not send `ended` at an archive's end** (memory iptv-playwright-chromium-media, leg 185). Diagnose a stuck media test from its `trace.zip`: unzip it and read `1-trace.network` (JSON lines with each request's URL, response headers such as `x-mock-archive-start`/`-end`, and times).
- **The mutation runner's result lines all contain "killed":** wait for its last line, `DONE n/m killed; not killed: [...]`. Never run an e2e or `pnpm test` while it runs (it edits the sources in place).
- **An existing test can pin "a key does nothing":** 25d's test pressed PLAY_PAUSE on live expecting no pause. A new key on a screen: grep the tests for that intent first.
- **`playRow` must clear `held` before `c.play`:** the controller's `opening` would otherwise `release` the hold and wipe the archive the resume just set.
- **The info bar's row is full** (80 px left in English, 70 px with Larger text). "Picture: Stretch" runs about 11 px into the bar's end padding in English with Larger text, unseen by the walk ("Fit"). 66e must find room for "Go live".
- **`LiveApp.tsx` paints the guide only for the screen ids it lists** (`GUIDE_SCREEN`, `DETAILS_SCREEN`, `NOW_SCREEN`). A new dialog over the guide must join that gate.
- **OK on the guide's cell on air before its programmes are read plays at once** (a placeholder). An e2e that expects the menu needs `settled(page.getByTestId('guide-screen'))` first.
- **Equivalent guards:** an unchanged signal write, or `screen.update(zone)` with the same count, notifies no one. A "same value, skip" guard there is an equivalent mutant: drop it rather than keep it.

**Older, still true:**
- **The mock's archives stop at now** (66a). For a programme on air in a unit test, the pinned NOW (12:00) starts a new slot on every channel: use `mock({ now: () => NOW + 10 * MINUTE })`. e2e on the real clock (`now: () => Date.now()`) is fine; compare a start with the programme on air just before and just after the key.
- **`FakeController.set` tells listeners on every call**, the same state twice included. `FakeController.pause()` only changes `playing`/`buffering` to `paused`; its `container` applies from the next `set`.
- **A status handler that starts a play** does it from a 0 ms timer (`timers.set(fn, 0)`), cleared in `cancelSeek`, not inside the controller's callback.
- **A check shows `pending | 0` while its job is `in_progress`.** Read the run's jobs (`gh api …/actions/runs/<id>/jobs`) before calling it queued.
- **CI scope:** a mock-only change runs media and skips engines; an `apps/tv/src/player` change runs engines (chrome68) and media.
- **The Arabic catalog test refuses Latin letters** ("HD" and "4K" fail), and a plural in Arabic needs one in English too (the test compares their counts).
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
- **Python patch scripts:** write them with the Write tool into the job's tmp, use `newline=""`, run with `python -X utf8`. Heredoc patches break on TS template literals, `\n` and quotes.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed** (`crypto-vectors.spec.ts`, `tv-bundle.spec.ts` read `dist/`). Never build while an e2e runs.
- **`search-throttled` can flake on CI:** rerun once.
- **A calibrated budget must sit below CI's 3× too** (memory timing-budgets-calibrated).
- **`gh pr merge` can get a GraphQL 500 and not merge.** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works. (It merged first time this leg.)
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`.
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Math.floor`/`max`, Preact `effect`/`computed`.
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
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI. (66d's CSS was the player's hint, not a list row; CI's engines job passed.)
- **Budgets now:**
  - Tizen main.js 432.3 of 500 KB (webOS 418.5);
  - settings.js 156.0 of 200;
  - ar.js 51.9 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job. `packages/player/src/`, the data layer and `apps/mock-provider` run the media job; an `apps/tv`-only change skips media but runs engines when the player or boot code changes. An `apps/web` change runs the web job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only. A push to the branch with no PR open needs no flip.
- **CI waits:**
  - one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - or bounded foreground loops of 12 × 45 s (read `gh pr checks` directly: the watcher's file is empty while it rewrites it);
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending.
  - CI has 9 checks, about 13–14 min (media is last). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`. Use `gh run rerun <run> --failed` once the whole run is done.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e (the full chromium project takes about 11 min locally); check free memory first (7.8 GB free this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.
- **No `cd "<wt>" && …` compounds** (one slipped in this leg; it moved the session's working directory into the worktree): use `--dir`, `-C` and absolute paths.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value (made-up strings like `lablo-ci-not-a-secret` are fine).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Step 66g is `[needs TV]`: legs skip it when no TV answers.

## Open decisions and gates
- **The screensaver during a live pause** (66d, leg 185's call, reversible): it comes, as Samsung's certification wants (VI-GP-08), against PLAN-2 §6.5's "stays away while paused". One line in the controller if Omar wants PLAN-2's way. Not blocking.
- **Where "Start over" sits** (66c, leg 184's call, reversible): at the end of the programme's line, because the row is full. Omar can ask for another place. Not blocking.
- **A resume or start over reaching its programme's end** shows "The programme has ended" (25d's card) rather than running on into the next programme. 66e or 66f may change it. Not blocking.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). Not blocking; Omar can ask for it.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route, the TV's telemetry and diag too). Omar can ask for fail-open on telemetry only. Not blocking.
- **Preview deployments at step 34:** whether previews get their own database or none. Step 34's call.
- **Start over's live edge** (66b): 2 minutes (`LIVE_EDGE_MS`), and a play of under a minute goes live. Constants; Omar can change them.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **Press these keys for 66d** (`pnpm mock:media` once, then `pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it; Arabic with `?locale=ar-SA`; Space is PLAY/PAUSE):
   - OK on "Lablo Test 1 SMPTE"; once the picture moves, Space: the picture stops, and the bar shows a seek bar with "Paused", the programme's timeline and "1 min behind live"; "Start over" is gone;
   - wait two minutes: "2 min behind live" (or 3);
   - Space: the programme plays from the minute you paused, still "N min behind live";
   - Space, then LEFT: it plays from a minute before the pause;
   - CH+ twice to "Lablo Test FR - Mire", Space: the picture stops, "Paused" beside the channel's name; Space: it plays live again, and "This channel has no catch-up: back to live" shows above the bar for 5 s;
   - leave a pause for longer than the TV's (or the PC's) screensaver delay: the screensaver may come; that is wanted (Samsung's rule).
2. **Press these keys for 66c** (as above): on "Lablo Test 1 SMPTE" the bar shows "Start over" at the end of the programme's line (RIGHT six times; LEFT in Arabic); OK plays the programme from its start, and its seek bar ends with "N min behind live"; the guide's cell on air of the first row opens "Watch live" / "Start over".
3. **66a (nothing on screen):** run `pnpm mock --scenario catchup-lag`. In another terminal, `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` (epoch s) two minutes before now. A start one minute ago answers `404 Not in the archive yet`.
4. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files; `pnpm build:web`, then `pnpm --filter @lablo/web start`, and http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`. After step 34: the runbook web.md "Deploying" checklist, top to bottom.
5. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
6. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows "Checking…", "Measuring…" with a bar, then a speed and "Fast enough for 4K"; with `?kbps=1000` on the file's link, about 8 s of bar, then "Too slow for smooth video".
7. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query: `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
8. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
9. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
10. **The Chromium 68 build, ar.js, the speed line, 66c and 66d on the real TVs:** install today's main on the LG and the Samsung; open live, the guide (OK on a cell on air of a catch-up channel), Settings and the player once; press PLAY/PAUSE on a live channel and again; switch to Arabic. A leg does it when a TV answers by itself.
11. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
12. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
13. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
14. **Audio Guidance** on an LG that offers it (part of step 86).
15. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read, including 64b's speed words, 66c's "ابدأ من البداية" and 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر".
16. **Release:** `pnpm release:check --no-build`.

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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–185 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
