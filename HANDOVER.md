# Lablo IPTV: relay leg 187 opening prompt (written by leg 186, 2026-11-29)

You are leg 187 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–185** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65 and 66a–66d. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 295 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 185** did 66d, pause on live (PR #221 as `a5d2478`): PLAY_PAUSE on live holds the channel; with catch-up the bar shows a paused catch-up and resume plays the archive from the pause minute; `behind` ("12 min behind live").
- **Leg 186 (this one) refined and did 66e, rewind on live and "Go live"** (PR #222, merged as `dd2ff39`; tick `787804d`). TV app code only: no deploy, no migration.
  - **Refined first** (the block "Refined in leg 186" under 66e in RELAY.md).
  - **RW** on a channel playing live with catch-up (no catch-up, movie, card, hold or zap waiting) rewinds 5 minutes; **LEFT** rewinds a minute **only while the bar is hidden** (with it up, LEFT moves the focus, as in a catch-up). RIGHT and FF on live are unchanged. LEFT is back in Arabic too (the timeline runs left to right).
  - **The programme** is the one on air now: the app's `heldProgramme(row, now)` (66d's option). The target **stops at its start**, as every catch-up seek does (the previous programme is the guide's).
  - **66d's shape** (`player-state.ts`'s `rewindLive`, `overLive`): the bar shows the programme as a catch-up at once, over the live stream that plays on under it (the seek bar focused, the waiting target, "N min behind live"). **One URL play** follows `SEEK_DELAY_MS` after the keys rest, cut **down** to the target's minute (`applySeek`'s floor for any seek from a still-live stream, holds included). So "a minute back" asks 60–119 s back, as 66a's scenario assumed.
  - **Dropping the preview:** anything that drops the waiting seek (`cancelSeek` → `backToLive`) leaves the bar live with no new play: FF back to now, a zap, a digit, Back, "Still watching?", a card when the live stream fails (its "Try again" plays live), or "Go live".
  - **Found in the e2e: the live edge for seeks.** The keys take time, so RW then FF landed a few ms short of now and played the newest minute. Now, in a catch-up that came from live (a hold, a rewind, a play asked for on air), **a forward seek inside `LIVE_EDGE_MS` (2 min) of now goes live**. Backward seeks never do; a programme gone by keeps 25d's last minute.
  - **"Go live":** the seventh action (`GO_LIVE_ACTION` 6, `'goLive'`; never shown with "Start over", which is live-only).
    - It shows while the catch-up came from live: a private `fromLive` signal, set with `behind` in `showPosition`; `close` now resets both through `showPosition`.
    - It is drawn at the end of the seek bar's row (`.player__seek-row`, after "N min behind live").
    - OK plays the bar's channel live (`go(target)`).
    - Strings: `player.goLive` (en "Go live", ar "انتقل إلى البث المباشر").
  - **"Picture: Stretch":** in English with Larger text the six buttons need 1604 px of the bar's 1664, and flex had narrowed the pencil to 68 px. The row's buttons are now `flex: none` and Larger text's gaps 8 px (20 px spare).
  - **Tests:**
    - written first and run failing (8): `player-state.test.ts` +7, plus 66c's catch-up bar, which now has "Go live";
    - e2e `live-rewind.spec.ts` (new; en, ar; the mock's archive answers by an `onResponse` hook);
    - `player-media.spec.ts`'s rewind (en, ar; picture moving, "Go live", `expectFits`);
    - text-fit walk: `look('player-stretch')`, "Go live" before `look('player-behind')`, and `inBar()` at each player look (no bar button in its padding, the pencil square);
    - **mutation** 43/43 (`artifacts/mutate66e.py`).
  - main.js Tizen **433.0 KB** (+0.7), webOS 419.3.
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **LEFT on live with the bar hidden now rewinds a minute** on a catch-up channel (it used to show the bar), and RW rewinds 5 minutes. An accidental LEFT starts an archive play after 0.6 s; FF or "Go live" undoes it.
  2. **A forward seek inside 2 minutes of now goes live** in any catch-up that came from live (a start over, a resume, a hold, a rewind, a programme on air from the guide). RIGHT from 3 minutes behind goes live.
  3. **The info bar's CSS:** the row's buttons never shrink and Larger text's gaps are 8 px; a catch-up from live has a 72 px seek row with "Go live".
- **CI flake seen:** `verify (unit)` failed once on `test/tv-data-engine-extras.test.ts` ("reports a dead extras worker…", `setBusy:true` missing; step 62b's real-timer test). Untouched by this leg; 10/10 locally; green on `rerun --failed` (memory iptv-ci-media-ffmpeg-apt).
- **Next: step 66f** (edge cases). Refine first, then build under "Standard done".

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 66** (phase 13): the "Refine first against" list, leg 183's "Refined" block (its "66f" bullet: the retry ladder and the lag per source, `catchup-lag`), 66d's and 66e's "Refined" blocks, and **66f's four items** (the fourth was added in leg 186);
   - the last progress rows (legs 185 and 186).
2. **docs/PLAN-2.md §6.5** ("The newest minutes", "Risks"); architecture.md "Built in step 66a" through "Built in step 66e".
3. **66f's files and pointers:**
   - `apps/tv/src/player/player-state.ts`:
     - `onStatus` (66b's `askedOnAir` archive-end branch, 66d's `release` when the controller leaves `paused`, the card branch);
     - `onward`, `playRow`, `applySeek`, `rewindLive`, `resumeHeld`, `playOn` (25d's run-on for streams that play past the end; it uses `programmeAt`).
   - `apps/tv/src/player/catchup.ts`: `archiveDays` (`Infinity` when a channel states no days), `archiveFrom`, `inArchive`, `catchupRequest`.
   - `apps/tv/src/data/engine.ts:161`: `SourceFacts` (`outputFormats`, `zone`), the first candidate home for a learned lag per source (leg 183's note).
   - **A refused archive** reaches the player as failure `PRV-HTTP-404` (category `provider`, `packages/player/src/failure.ts:86`), after the controller's ladder (`packages/player/src/ladder.ts`) gives up.
   - **The mock:** a start inside the lag answers 404 "Not in the archive yet". Scenario `catchup-lag` is 120 s; `?mock_fault=catchup-lag:N` sets it per request (runbook mock-provider.md "Faults").
   - `main.tsx`: `programmeAt` (an async `DataEngine.nowNext` at a time), `heldProgramme`, `startOver`, `catchupRequest`.
   - e2e: `live-rewind.spec.ts` and `live-start-over.spec.ts` (the non-media pattern), `player-media.spec.ts` (the picture).
4. **Memory:**
   - iptv-ui-test-gotchas (leg 186: a manual clock hides keys that take time; INFO hides the bar in non-media e2e; DOWN-poll to the buttons in media e2e);
   - iptv-text-fit-check (leg 186: `inBar`);
   - iptv-playwright-chromium-media (leg 185: native HLS may not send `ended` at an archive's end);
   - iptv-mock-provider-gotchas (on air needs NOW + 10 min in unit tests; channels without archive 104, 107–111);
   - iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-tv-bundle-polyfills, mutation-script-windows (wait for the runner's `DONE` line).

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `787804d` (tick 66e) and `dd2ff39` (PR #222's merge).
   - origin/main is `dd2ff39`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 66f: refine first** (write a "Refined in leg 187" block into 66f). Decide:
   - **The newest minutes refused:** an archive asked from live (a rewind, a resume, a start over near now) that fails `PRV-HTTP-404`: play one minute further back, then go live with a message (a hint like 66d's `liveAgain`, its words new).
     - Where the retry happens: `onStatus`'s card branch, before the error card.
     - How often: once per ask.
     - Which failures count: only `PRV-HTTP-404` from a catch-up asked on air.
   - **"Keep the lag found per source":** a refused minute teaches the source's lag. Decide:
     - where it lives (`SourceFacts` in the data engine, or an app-side map keyed by `src`);
     - whether it persists (kv) or lasts one run;
     - how later rewinds use it (start that much further back).
   - **A pause longer than the provider holds the connection:** today the hold ends when the controller leaves `paused` (`release`), so a dropped connection loses the pause minute. Keep the hold, so that resume still plays the archive from the pause minute, when the controller fails or reconnects while held. Check what each engine does with a long-paused live stream; the FakeController can send `reconnecting` or `failed` while paused.
   - **A channel whose catch-up days are unknown** (`archiveDays` `Infinity`): what start over, hold and rewind do, and what happens when the provider refuses an old minute.
   - **The run-on (added in leg 186):** a catch-up that came from live (a start over, a resume, a rewind) reaching its programme's last minute shows 25d's end card. Run on into the next programme (`programmeAt`) instead, keeping "behind live". `askedOnAir` is per play, so a seek after the programme went off air loses "behind live" today; a "came from live on this channel" flag kept through the play-ons is the likely fix.
   - **Native HLS and `ended`** (leg 185): if the desktop player may not send `ended` at an archive's end, decide whether the player should also notice a position that stopped at the archive's end.
3. **Build 66f** under "Standard done":
   - failing tests first, *run* before the code;
   - the mutant list written first (`artifacts/mutate66e.py`'s shape: the runner `mutate63a.py` through importlib);
   - e2e over 66a's scenario in en and ar: RW from live under `catchup-lag` gets the refusal, one minute back, then live with the message, the requests read from the mock's `onResponse` hook (live-rewind's pattern);
   - text-fit for any new hint (a pause or a refusal needs a picture: `player-media.spec.ts`'s `expectFits`);
   - a "press these keys" list.
4. **CI and merge** per memory iptv-repo-public-lablo:
   - a secrets scan of `dd2ff39..HEAD`, then make the repo public, wait about 30 s, push, `gh pr create`;
   - wait about 20 s, then one background watcher;
   - merge on green (a merge commit, branch kept), and make the repo private again at once;
   - wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the row, commit.
5. **Then 66g** (`[needs TV]`: only if a TV answers by itself, else it goes to "Checks for Omar"), and step 67 if the leg is light; otherwise write leg 188's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `dd2ff39`. Then `787804d` (tick 66e) and this handover's commit, both pushed to the branch.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 186 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next` (leg 182's build with made-up production names: a local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first);
  - `dist/`: **leg 186's build of 66e**;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py` to `mutate66e.py`;
    - the logs `mutate66e-unit.log`, `verify66e-test.log`, `build66e.log`, `lint66e.log`, `typecheck66e.log`, `e2e66e-related.log`, `e2e66e-media.log`, `textfit66e.log`;
    - screenshots `live-rewind-{en,ar}.png`, `player-live-rewound-{en,ar}.png`, `text-fit/*-player-stretch.png`;
    - the 21L tools, `artifacts/probe61c/`, the r2 and test-stream samples.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped (`pnpm web:stand-ins` starts them).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 186):**
  - **PR #222:** CI 9/9 green after one `rerun --failed` of `verify (unit)` (the extras flake above; engines chrome68 9m9s, media 14m7s, e2e 9m0s and 11m38s).
  - **Locally:**
    - lint and typecheck;
    - `pnpm test`: 10,044 passed (385 files);
    - `live-rewind.spec.ts` 4/4 (en, ar);
    - related e2e 37/37 (live-rewind, live-start-over, player, guide-catchup-seek, guide-catchup, clock-guide-key, hello);
    - media 4/4 (66d's and 66e's, en and ar);
    - the text-fit walk 4/4;
    - `build:tv` within every budget; mutation 43/43.
  - **Tests were written first and seen failing** (8) before the code.
  - **Looked at:** the rewound bar with "Go live" in en and ar (synthetic and real pictures), and Stretch with Larger text in English (20 px spare, the pencil square).
- **Not verified:**
  - **On the TVs:**
    - everything since step 61 (the Chromium 68 build, ar.js, the speed test, the funnel sends);
    - 66c's bar and menu; 66d's pause (the remotes' PLAY/PAUSE keys, AVPlay's and webOS's pause on a live picture, whether a screensaver sends `hidden`, whether each TV's player sends `ended` at an archive's end);
    - 66e: the remotes' RW keys reaching `RW` (Samsung `MediaRewind`, LG's), LEFT with the bar hidden, the seek row's look on the TVs' fonts;
    - step 66g's whole list.
  - **Start over, resume and rewind on a real picture to the archive's end:** the desktop's native HLS stalled there once (leg 185).
  - **Real providers:** how far behind their archives of a programme on air run (PLAN-2's risk, 66f's ladder); whether an archive past now is cut, grows or is refused; how long they hold a paused live connection.
  - **Against the real services (step 34):** the adapters and pings against R2 and Upstash, R2's `NoSuchBucket` body, the CORS file as wrangler reads it, a phone's upload through R2's CORS.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A manual clock hides "the keys take time".** A unit test pressed RW then FF with no time between; the e2e's real milliseconds made FF land short of now. Advance the test clock between keys for anything compared with `wall()`.
- **Non-media e2e:** the placeholder streams never play, so the bar never hides by itself. `remote.press('INFO')` and `data-info="false"` give "the bar hidden".
- **Media e2e:** once a catch-up plays, the bar may have hidden. Reach the buttons with `expect.poll(async () => { await remote.press('DOWN'); return remote.focusPath(); }).toBe('player/actions/0')`.
- **`misfits` measures a box's border, not its padding, and flex shrinks rather than overflowing.** The walk's `inBar()` checks the bar's padding and the pencil's square. CSS that only adds slack can't be killed by a walk: name it in the mutation script.
- **`cancelSeek` now also drops a rewind's preview** (when `overLive` and no hold). `playRow` clears `held` and `overLive` before its `cancelSeek`, as 66d's gotcha requires for `held`.
- **Two resets are equivalent mutants** (named in `mutate66e.py`): `overLive = false` in `playRow` and in `backToLive`.
- **The desktop's keys** for "press these keys": Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO (`e2e/remote-keys.ts`).
- **No `cd` compounds:** one slipped again this leg (`cd "<wt>" 2>/dev/null; pnpm …`) and moved the session's working directory into the worktree. Harmless, but use `--dir`, `-C` and absolute paths.

**Leg 185, still true:**
- **A pause needs a picture.** Paused states are tested in `player-media.spec.ts` (`LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/player-media.spec.ts --project=playback-media -g "…"`). Its `expectFits(page, root)` checks both sizes by setting `data-large-text="on"` on `<html>` (fine for the player bar; lists also need `setRowScale`).
- **Native HLS on the desktop may not send `ended` at an archive's end.** Diagnose a stuck media test from its `trace.zip` (`1-trace.network`: JSON lines with each request's URL and headers such as `x-mock-archive-start`/`-end`).
- **The mutation runner's result lines all contain "killed":** wait for its last line, `DONE n/m killed; not killed: [...]`. Never run an e2e or `pnpm test` while it runs (it edits the sources in place).
- **An existing test can pin "a key does nothing":** grep the tests for an intent before giving it a meaning on a screen.
- **The info bar's row of six** has 20 px left in English with Larger text and "Picture: Stretch" (after leg 186's 8 px gaps); new buttons go on other lines (66c's slot on the programme's line, 66e's at the seek row's end).
- **`LiveApp.tsx` paints the guide only for the screen ids it lists.** A new dialog over the guide must join that gate.
- **OK on the guide's cell on air before its programmes are read plays at once.** An e2e expecting the menu needs `settled(page.getByTestId('guide-screen'))` first.
- **Equivalent guards:** an unchanged signal write, or `screen.update(zone)` with the same count, notifies no one: drop a "same value, skip" guard there.

**Older, still true:**
- **The mock's archives stop at now** (66a). For a programme on air in a unit test, use `mock({ now: () => NOW + 10 * MINUTE })`. e2e on the real clock is fine; compare a start with the programme on air just before and just after the key.
- **`FakeController.set` tells listeners on every call**, the same state twice included. `FakeController.pause()` only changes `playing`/`buffering` to `paused`.
- **A status handler that starts a play** does it from a 0 ms timer (`timers.set(fn, 0)`), cleared in `cancelSeek`.
- **A check shows `pending | 0` while its job is `in_progress`.** Read the run's jobs before calling it queued.
- **CI scope:** an `apps/tv/src/player` change runs engines (chrome68) and media; a mock-only change runs media and skips engines.
- **The Arabic catalog test refuses Latin letters**, and a plural in Arabic needs one in English too.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Don't read a page's line order right after it opens;** wait for a line with a positive match.
- **Fake timers beside a listening server:** `vi.getTimerCount()` counts the server's keep-alive timers.
- **Mutation:** a test that computes with a constant can't kill a changed constant; a fast e2e kill needs an unmutated control run; equivalent mutants hide in guards; never wrap a mutation script in an outer `timeout`; web mutants that only an e2e catches need `build:web` in their command.
- **`next.config.ts` can import a relative TS module** (keep it import-free); `headers()` lands in `.next/routes-manifest.json` at build.
- **A route module's module-level state persists across tests in one file:** `vi.resetModules()`, then `await import(route)`.
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date; 0 gives an expired doc.
- **Python patch scripts:** write them with the Write tool into the job's tmp, use `newline=""`, run with `python -X utf8`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e runs.
- **A calibrated budget must sit below CI's 3× too.**
- **`gh pr merge` can get a GraphQL 500 and not merge:** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works.
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`.
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Math.floor`/`max`, Preact `effect`/`computed`.
  - Write ES2019, with UI text from the catalogs.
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
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI. (66e's CSS was the player bar's buttons, not a list row; CI's engines job passed.)
- **Budgets now:**
  - Tizen main.js 433.0 of 500 KB (webOS 419.3);
  - settings.js 156.0 of 200;
  - ar.js 51.9 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only. A push to the branch with no PR open needs no flip.
- **CI waits:**
  - one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–15 min (media is last). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, and leg 186's `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public).
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (9.4 GB free this leg).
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
- **66e's calls (leg 186, all reversible, none blocking):**
  - LEFT rewinds only with the bar hidden (RW always);
  - a rewind stops at the programme on air's start (the previous programme is the guide's);
  - a forward seek inside 2 minutes of now goes live from live (`LIVE_EDGE_MS`);
  - "Go live" sits at the end of the seek bar's row.
- **The screensaver during a live pause** (66d, leg 185's call, reversible): it comes, as Samsung's certification wants (VI-GP-08), against PLAN-2 §6.5's "stays away while paused". One line in the controller if Omar wants PLAN-2's way. Not blocking.
- **Where "Start over" sits** (66c, leg 184's call, reversible): at the end of the programme's line. Not blocking.
- **A catch-up from live reaching its programme's end** shows "The programme has ended" (25d's card): 66f's fourth item now.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). Not blocking; Omar can ask for it.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route, the TV's telemetry and diag too). Omar can ask for fail-open on telemetry only. Not blocking.
- **Preview deployments at step 34:** whether previews get their own database or none. Step 34's call.
- **Start over's live edge** (66b, and since 66e the seeks' too): 2 minutes (`LIVE_EDGE_MS`), and a play of under a minute goes live. Constants; Omar can change them.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung);
  - the `tv-data-engine-extras` test's real timers (fake timers, or wait for the call), if it flakes again.

## Checks for Omar
1. **Press these keys for 66e.**
   - **Setup:** `pnpm mock:media` once, then `pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it; Arabic with `?locale=ar-SA`.
   - **Keys:** `r` is RW, `f` is FF, `i` is INFO, Space is PLAY/PAUSE.
   - On "Lablo Test 1 SMPTE" playing live, press `r`: the bar shows the programme's seek bar with "5 min behind live" (fewer if the programme began under 5 minutes ago) and "Go live" at its end. A moment later the picture jumps back.
   - `r` twice quickly: 10 minutes back, in one jump.
   - DOWN, then RIGHT six times (LEFT in Arabic) to "Go live", then OK: live again, with "Start over" back on the programme's line.
   - `i` (the bar hides), then LEFT: a minute back.
   - `f`: live again (one is enough within 2 minutes of live).
   - `r` then `f` at once: nothing happens, and the bar stays live.
   - On "Lablo Test FR - Mire" (no catch-up): `r` does nothing; `i`, then LEFT, shows the bar.
   - Picture → Stretch with Settings › Larger text on: the row of buttons stays inside the bar, and the pencil stays round.
2. **Press these keys for 66d** (as above):
   - OK on "Lablo Test 1 SMPTE"; once the picture moves, Space: the picture stops, and the bar shows "Paused", "1 min behind live" and "Go live";
   - Space again: the programme plays from the minute you paused;
   - on "Lablo Test FR - Mire", Space twice: live again, and "This channel has no catch-up: back to live" shows for 5 s;
   - leave a pause past the screensaver delay: the screensaver may come; that is wanted (Samsung's rule).
3. **Press these keys for 66c:** on "Lablo Test 1 SMPTE" the bar shows "Start over" at the end of the programme's line (RIGHT six times; LEFT in Arabic). OK plays the programme from its start, with "N min behind live" and "Go live". The guide's cell on air of the first row opens "Watch live" / "Start over".
4. **66a (nothing on screen):** run `pnpm mock --scenario catchup-lag`. In another terminal, `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now; a start one minute ago answers `404 Not in the archive yet`.
5. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files. Then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`. After step 34: the runbook web.md "Deploying" checklist, top to bottom.
6. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
7. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection measures, then shows a speed with "Fast enough for 4K".
8. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query is `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
9. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
10. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
11. **The Chromium 68 build, ar.js, the speed line, and 66c–66e on the real TVs:** install today's main on the LG and the Samsung, then:
    - open live, the guide (OK on a cell on air of a catch-up channel), Settings and the player once;
    - press PLAY/PAUSE on a live channel twice, then RW, then "Go live";
    - switch to Arabic.
    A leg does it when a TV answers by itself.
12. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
13. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
14. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
15. **Audio Guidance** on an LG that offers it (part of step 86).
16. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", and 66e's "انتقل إلى البث المباشر".
17. **Release:** `pnpm release:check --no-build`.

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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–186 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
