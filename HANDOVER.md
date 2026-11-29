# Lablo IPTV: relay leg 190 opening prompt (written by leg 189, 2026-11-29)

You are leg 190 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–188** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f and 67a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 320 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 189 (this one) split step 67b and did 67b1** (PR #225, merged as `3e11538`; tick `c067a0e`). Logic only: nothing in the app calls it yet. No deploy, no migration.
  - **Why the split:** 67b was built whole first. The UI's ripple was more than one leg: the rows' "Next" column goes beside the box, and the Chromium 68 walk (`tools/engines/src/live.ts`), `live.spec.ts`, `live-throttled.spec.ts` and the text-fit walk all read it. The block "Split in leg 189" under 67b in RELAY.md has both halves.
  - **67b1, merged:**
    - **`live-state.ts`:** `PREVIEW_DELAY_MS` (600), `LIVE.previewWidth`/`previewHeight` (640x360), `previewBox(rtl, storageLine)` (x 1184, or 96 in Arabic; y 134, or 170 under the storage line), the option `preview(index | null)`, and `followPreview` in `afterChange`.
      - The wait starts on the live screen's own screen, zone `channels`, status `ready`, on a row that is read. Any other channel, zone or screen ends the wait and the preview at once (`null` is sent only once one played).
      - Channels are compared by key. A refresh holds the preview while it looks for the focused channel (`relocating`). A reload and `dispose` end it.
    - **`player-state.ts`:** `preview(index, box)`, `endPreview()`, `previewing`, `previews` (a count; `plays` leaves previews out), the option `previewChrome(on)`, and `PlayerLike.setPreview`.
      - A preview opens in order: the box, then the hole, then `liveRequest` (with the account's formats). The player's screen stays closed: no bar, no hold, not `tuned`.
      - The same row again moves only its box. An end closes the hole, drops the box, then stops the stream. The player opening drops the box and plays its own stream.
      - The config's refusal keeps previews off and ends one. A failed preview shows no card.
    - architecture.md "Built in step 67b1".
  - **Tests:** written first; 25 of the first 26 failed before the code (the 26th is a pin). `live-state.test.ts` +15, `player-state.test.ts` +14. **Mutation:** 45/45 on the second pass (`artifacts/mutate67b.py`; 42/46 on the first, the survivors fixed).
  - **67b2, built and parked** (gitignored, in the worktree):
    - `artifacts/67b-ui.patch`: main's wiring, `PreviewColumn`, the hole CSS, `setPreviewChrome`, `live.previewFailed` in en and ar;
    - `artifacts/67b2-draft/e2e/live-preview.spec.ts` and `colours.ts`: drafts, never run.
    - A copy of the patch is in the job's tmp folder too, but rely on the worktree's.
  - main.js Tizen **436.5 KB** (+1.1), webOS 422.8, ar.js 52.0, settings.js 156.0.
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **`reread`'s `findRow` callback was restructured** (a `found()` helper that ends the hold and follows the focus again). The focus-move condition is unchanged and every refresh test passes, but every catalog, list and lock refresh goes through it.
  2. **The player's `openScreen` now calls `endPreview(false)` first, and the refusal subscription now acts while the player is closed** (`endPreview(true)`). Both do nothing while nothing previews (`previewing === -1`), which is all of today's app.
  3. **`PlayerLike` gained `setPreview`.** Only the real controller and the test fake implement it; any other stand-in must add it.
- **No TV answered** (the LG timed out): **66g stays open.**
- **Next:** 66g only if a TV answers by itself; otherwise **step 67b2**.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 67** in full: "Refined in leg 188", then 67a, 67b with its "Split in leg 189" block (67b1 and 67b2, your design and to-do), and 67c–67e;
   - step 66g (`[needs TV]`);
   - the last progress rows (legs 188 and 189).
2. **docs/PLAN-2.md §6.6**; architecture.md "Built in step 67a" and "Built in step 67b1".
3. **67b2's files** (grep; line numbers drift):
   - `artifacts/67b-ui.patch` (read it whole: about 370 lines);
   - `apps/tv/src/live/LiveApp.tsx`, `live.css`, `apps/tv/src/player/stage.ts`, `player.css`, `apps/tv/src/main.tsx` (`showLive`: `resumeCheck`, `createLive({...})`, `createPlayer({...})`, `gated`);
   - `tools/engines/src/live.ts` (`LIVE_BOXES`, `LIVE_LABELS`, `LIVE_VIEW_FUNCTION`, `rowProblem`) and its tests (`live.test.ts`; the onboarding, backup and code walks' tests build row views with `next`);
   - `e2e/live.spec.ts` (`checkRows`, `layout`), `e2e/live-throttled.spec.ts:115`, `e2e/text-fit.spec.ts` (the step "live, its header and the guide"), `e2e/player-media.spec.ts` (`colours`, `expectMoving`), `e2e/player.spec.ts` (its mock 404s stream 104, row 5).
4. **Memory:** iptv-ui-test-gotchas (leg 189's lines), iptv-text-fit-check, iptv-css-pipeline-gotchas, iptv-old-engine-walk, iptv-playwright-chromium-media, iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-tv-bundle-polyfills, mutation-script-windows, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `c067a0e` (tick 67b1) and `3e11538` (PR #225's merge).
   - origin/main is `3e11538`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG). Try the Samsung only when the PC is on Omar's hotspot (memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, and run 66g's list. Otherwise leave 66g open and go on.
3. **Step 67b2: the box on screen.** Its to-do is in RELAY's 67b2 block.
   - **Start:** `git -C "<wt>" apply --check artifacts/67b-ui.patch`, then `git -C "<wt>" apply artifacts/67b-ui.patch` (it doesn't stage). Run typecheck, then look at it in `pnpm dev` with `pnpm mock`: the column, the box, the failure line.
   - **The e2e:**
     - Copy `artifacts/67b2-draft/e2e/colours.ts` and `live-preview.spec.ts` into `e2e/`. Make `player-media.spec.ts` import `colours` from `./colours` (drop its copy).
     - Run the spec in en and ar and fix the draft: the pixel colours, the `<video>` style strings (`style.left = '0'` reads back as `0px`), the timing.
   - **Add a media test** (`LABLO_E2E_MEDIA=1`, project `playback-media`): Lablo Test 1 SMPTE plays in the box. Colours inside the box are neither dark nor the background, and the background shows around it (`expectMoving`).
   - **The Chromium 68 walk** (`tools/engines/src/live.ts`):
     - rows have no next column now: read the column's next for the list's row (`data-state` `focused` or `memory`);
     - `rowProblem`: a guided channel's next must match on the list's row and be null on the others;
     - add `.live__info-time` to `LIVE_LABELS` and `.live__preview` to `LIVE_BOXES`;
     - update `live.test.ts` and the walks' tests;
     - then `pnpm verify:engines --self-test` (row and list CSS changed).
   - **The live specs:**
     - `live.spec.ts`: in `checkRows`, rows' next is null and the column shows the focused channel's; add the new boxes and labels to `layout`;
     - `live-throttled.spec.ts:115`: read next from `[data-testid=live-preview-next] .live__info-title`.
   - **The text-fit walk:** after `look('live')`, wait for `live-preview-failed` and `look('live-preview')`, at both sizes in en and ar.
   - **A mutation list for 67b2, written before the run:**
     - the hole CSS (no shadow, no `z-index: -1`, opaque box): the pixel check;
     - `narrow` (the rows' next back);
     - the failure line;
     - main's `resuming` gate (resume.spec: a relaunch onto the last channel opens no preview, `data-previews` stays 0 before Back);
     - the gate's stop.
   - **The whole e2e for side effects** (two shards, `--workers=2`), then the media specs (`player-media`, `playback-media`). A preview now starts 600 ms after any rest on the list, so watch for:
     - player.spec's stream 104 (row 5): a preview there logs 404 console lines;
     - specs that expect no console errors;
     - specs that count stream requests.
   - **Then CI and merge** (below). Write leg 190's progress row; tick 67b (both halves done) once 67b2 merges.
   - If 67b2 runs long: after the e2e passes, park what's left as a new patch and hand over (memory iptv-relay-overlap-ci).
4. **CI and merge** per memory iptv-repo-public-lablo:
   - a secrets scan of `3e11538..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`;
   - wait about 20 s, then start one background watcher;
   - merge on green (a merge commit, the branch kept), then make the repo private at once;
   - wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the progress row, commit.
5. **Then step 67c** (to full screen and back), if the leg is still light. Otherwise stop and write leg 191's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. origin/main is `3e11538`; on top of it `c067a0e` (tick 67b1) and this handover's commit, both pushed to the branch.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 189 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next` (leg 182's build with made-up production names: a local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first);
  - `dist/`: **leg 189's build of 67b1** (no UI change from 67a);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - **`67b-ui.patch`** and **`67b2-draft/e2e/`** (67b2);
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py` to `mutate67b.py`, and `mutate67b-list.md`;
    - leg 189's logs: `mutate67b-unit.log`, `lint67b.log`, `typecheck67b.log`, `test67b.log`, `test67b-unit.log`, `test67b-first.log` (the stubs run), `build67b.log`;
    - the 21L tools, `artifacts/probe61c/`, the r2 and test-stream samples, earlier screenshots.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped (`pnpm web:stand-ins` starts them).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 189):**
  - **PR #225:** CI 9/9 green on the first run (engines chrome68 9m35s, media 14m44s, e2e 9m24s and 10m28s).
  - **Locally:** lint and typecheck; `pnpm test` 10,099 passed (385 files); `build:tv` within every budget; mutation 45/45.
  - **Tests were written first and seen failing** (25) before the code.
- **Not verified:**
  - **67b2 in any form:** the patch was typechecked once (before the split), never run in a browser, e2e or on a TV. The draft spec never ran.
  - **67a/67b on the TVs:** whether `setDisplayRect` on a playing AVPlay moves the picture without a flash; webOS's `<video>` on its hardware plane when its box moves; whether the hole shows AVPlay's plane (67e).
  - **On the TVs:** everything since step 61 (the Chromium 68 build, ar.js, the speed test, the funnel sends); 66c's bar and menu; 66d's pause; 66e's RW keys; 66f's ladder, kept hold and run-on; step 66g's whole list.
  - **The kept hold in an e2e:** no e2e drops a paused connection or hides the app (unit tests only). A press-these-keys item covers the app's return.
  - **Real providers:** how far behind their archives run (66f's lag is learned per run), whether an archive past now is cut, grows or is refused, how long they hold a paused live connection, what error each TV's player gives for a refused archive, and how a provider's connection limit takes a preview's quick open and close (67d).
  - **Against the real services (step 34):** the adapters and pings against R2 and Upstash, R2's `NoSuchBucket` body, the CORS file as wrangler reads it, a phone's upload through R2's CORS.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A test that names a constant the code doesn't export yet can hang vitest for good:** `manualTimers.advance(NaN)` loops on the minute tick. Add stubs (exports and empty methods) before the first failing run.
- **A hung vitest:** find its own tree by command line (`Get-CimInstance Win32_Process`), then `taskkill /PID <its pnpm pid> /T /F`. A kill by start time is refused by the classifier.
- **A catalog refresh first shows the new list at the old focus index** (another channel, or none while its chunk loads) until `findRow` moves the focus. Anything that follows the focused channel must hold over that gap (`relocating`).
- **The player's shared `seq`:** anything that bumps it while the player is open drops the player's own pending row load or seek. Guard it (`endPreview` returns when nothing previews).
- **Guards behind guards survive mutation:** the screen check needed a pushed screen whose zone is also `channels`; the status check needed a favourites list on show when a refresh leaves no live channel (its `keyed` rows stay).
- **Heredocs in Bash broke on quotes** (`unexpected EOF`): Write the file, then `cat >>` it, or patch with a Python script (`newline=""`, `python -X utf8`, assert each old text occurs once).
- **Mutants of the two state files run in about 2 s each** (one test file each), so a 45-mutant run is a few minutes: run it in the foreground.
- **The hole's design (67b2, unverified):** `.live__screen.is-on` itself is the hole (`position: relative; z-index: -1; box-shadow: 0 0 0 1920px var(--color-bg)`, transparent) inside #app's stacking context (`#app` z-index 1). Its own children (the failure line) paint over its shadow. Nothing between it and #app may form a stacking context.

**Leg 188, still true:**
- **The controller's first play logs `stop` before `load`.** For "nothing stopped", snapshot `engine.log` after the play.
- **`await player.stop()` under `FakeClock` never settles:** write `void player.stop(); await clock.advance(100);`.
- **`FakeEngine.placing`** lists every `setRect`/`setFit` call.
- **A rounding mutant needs a case where it differs.** Work the numbers out before you write the expectation.

**Leg 187, still true:**
- **A refused archive is not `PRV-HTTP-404`** off Tizen's probe. Tests that mean "refused" use a `provider` failure with no `playing` in that play.
- **A chain flag needs tests where the per-play flag differs.**
- **An e2e over `catchup-lag` picks its moment:** press in a minute's first 20 s and 3 minutes into the programme on air (`live-lag.spec.ts`'s `goodMoment`). Its 404s log `console: Failed to load resource: … 404 (Not Found)`: filter that exact line.
- **In a non-media e2e the synthetic live stream never plays** (it fails quickly): wait on the live list, then open the player just before the key.
- **In a media e2e the bar hides once the picture plays:** DOWN-poll to `player/actions/0` before reading the seek bar's attributes.
- **`playRow(index, programme, from, keep, stepped)`:** `keep` carries the chain; plays that start fresh pass nothing.
- **`later(fn)`** is the one 0 ms slot after a status.
- **No `cd` compounds:** use `--dir`, `-C`, `--repo` and absolute paths.

**Leg 186, still true:**
- **A manual clock hides "the keys take time":** advance the test clock between keys for anything compared with `wall()`.
- **Non-media e2e:** `remote.press('INFO')` and `data-info="false"` give "the bar hidden".
- **`misfits` measures a box's border, not its padding, and flex shrinks rather than overflowing.** CSS that only adds slack can't be killed by a walk: name it in the mutation script.
- **The desktop's keys** for "press these keys": Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO (`e2e/remote-keys.ts`).

**Leg 185, still true:**
- **A pause needs a picture.** Paused states are tested in `player-media.spec.ts`; its `expectFits(page, root)` checks both sizes.
- **Native HLS on the desktop may not send `ended` at an archive's end.** Diagnose a stuck media test from its `trace.zip`.
- **The mutation runner's result lines all contain "killed":** wait for its last line, `DONE n/m killed; not killed: [...]`. Never run an e2e, `pnpm test`, lint or typecheck while it runs (it edits the sources in place).
- **An existing test can pin "a key does nothing":** grep the tests for an intent before giving it a meaning on a screen.
- **The info bar's row of six** has 20 px left in English with Larger text and "Picture: Stretch"; new buttons go on other lines.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists.** A new dialog over the guide must join that gate.
- **Equivalent guards:** an unchanged signal write, or `screen.update(zone)` with the same count, notifies no one.

**Older, still true:**
- **The mock's archives stop at now** (66a). For a programme on air in a unit test, use `mock({ now: () => NOW + 10 * MINUTE })`.
- **`FakeController.set` tells listeners on every call.** `FakeController.pause()` only changes `playing`/`buffering` to `paused`; `stop()` sets `idle` and counts `stops`. Since leg 189 it logs `order` (box, play, stop, and the page's `player`/`preview` on/off) and `boxes`.
- **A status handler that starts a play** does it from a 0 ms timer (now `later`), cleared in `cancelSeek`.
- **A check shows `pending | 0` while its job is `in_progress`.** Read the run's jobs before calling it queued.
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines (chrome68) and media; a mock-only change runs media and skips engines.
- **The Arabic catalog test refuses Latin letters**, and a plural in Arabic needs one in English too. The OK key is «موافق» in Arabic.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Don't read a page's line order right after it opens;** wait for a line with a positive match.
- **Fake timers beside a listening server:** `vi.getTimerCount()` counts the server's keep-alive timers.
- **Mutation:** a test that computes with a constant can't kill a changed constant; a fast e2e kill needs an unmutated control run; equivalent mutants hide in guards; never wrap a mutation script in an outer `timeout`; web mutants that only an e2e catches need `build:web` in their command.
- **`next.config.ts` can import a relative TS module** (keep it import-free); `headers()` lands in `.next/routes-manifest.json` at build.
- **A route module's module-level state persists across tests in one file:** `vi.resetModules()`, then `await import(route)`.
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date; 0 gives an expired doc.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e runs.
- **A calibrated budget must sit below CI's 3× too.**
- **`gh pr merge` can get a GraphQL 500 and not merge:** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works.
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`.
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Math.floor`/`max`/`round`, `Map`, Preact `effect`/`computed`.
  - Write ES2019, with UI text from the catalogs.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs.
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone before blaming a change.
- **TS 5.7+ `Uint8Array<ArrayBufferLike>` isn't a `BodyInit`:** cast `as Uint8Array<ArrayBuffer>`.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank (67e's box shots will need that in mind).
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow, row heights or the list's width,** run `pnpm verify:engines --self-test` before CI. Step 67b2's narrower list is exactly that.
- **Budgets now:**
  - Tizen main.js 436.5 of 500 KB (webOS 422.8);
  - settings.js 156.0 of 200;
  - ar.js 52.0 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only. A push to the branch with no PR open needs no flip.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done` (start only one; a second waiter on the same file is redundant);
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–15 min (media is last). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, and the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public).
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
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
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g and 67e are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **67b's calls (legs 188 and 189, all reversible, none blocking):**
  - 67b split into 67b1 (logic, merged) and 67b2 (the screen);
  - the preview box is the controller's (`setPreview`), with the picture mode drawn inside it (4:3 at the same share);
  - the box: 640×360 at the list's inline end, the rows dropping their "Next" column, and the list's focused row's name, now and next under the box (shown while the focus is on the rail too);
  - the player (not a new module) plays the preview, after 600 ms of rest on a channel row;
  - a move ends a preview at once (the box is a panel during the next wait), rather than keeping the old picture until the new one starts;
  - previews aren't counted in `plays` and aren't `tuned`;
  - a preview's failure is a line in the box, not the card;
  - the hole is the box itself (`z-index: -1` and a shadow), not a separately placed `.live__hole`;
  - the last channel's start goes first (a preview asked during its check waits);
  - no preview under the gate's stop.
- **Open for 67c and 67d:**
  - a preview left resting for hours holds the provider's connection and keeps the screensaver away ("Still watching?" counts only the player);
  - radio, adult and locked channels never preview (67c). Locked groups and channels are out of the list while locked, so no PIN is bypassed now;
  - whether a preview runs the whole ladder (60 s).
- **66f's calls (leg 187, reversible):** a refusal is any `provider` failure (not the account's) before a first frame; the newest minutes are 10 minutes and one step back per ask; the lag per source lives in the player for the app's run; a hold with catch-up keeps its pause minute through a dropped connection and the app's return; the run-on goes live inside the edge; the hint's Arabic needs a native reader.
- **66e's calls (leg 186, reversible):** LEFT rewinds only with the bar hidden (RW always); a rewind stops at the programme on air's start; a forward seek inside the live edge goes live; "Go live" sits at the end of the seek bar's row.
- **The screensaver during a live pause** (66d, leg 185's call, reversible): it comes, as Samsung's certification wants (VI-GP-08), against PLAN-2 §6.5's "stays away while paused". Not blocking.
- **Where "Start over" sits** (66c, leg 184's call, reversible): at the end of the programme's line. Not blocking.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). Not blocking.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only. Not blocking.
- **Preview deployments at step 34:** whether previews get their own database or none. Step 34's call.
- **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`; the lag can widen it): constants; Omar can change them.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung);
  - the `tv-data-engine-extras` test's real timers (fake timers, or wait for the call), if it flakes again.

## Checks for Omar
1. **67b1 has nothing on screen** (logic only). Its press-these-keys come with 67b2: in `pnpm dev` with `pnpm mock`, rest on a channel of the live list for a moment: the box at the list's end shows it (on the desktop the mock's streams don't play, so a black box and "This channel didn't play here"); moving away empties the box at once; OK still opens the player.
2. **Press these keys for 66f.**
   - **Setup:** `pnpm mock:media` once, then `pnpm mock --scenario catchup-lag` and `pnpm dev`; add the mock's Xtream login as onboarding offers it; Arabic with `?locale=ar-SA`.
   - **Keys:** `r` is RW, `f` is FF, `i` is INFO, Space is PLAY/PAUSE.
   - On "Lablo Test 1 SMPTE" playing live, in the first half of a minute: `i` (the bar hides), then LEFT. After a few seconds the picture plays from about 2–3 minutes back ("2 min behind live", "Go live"), with no error card.
   - Back to live (`f` or "Go live"), wait a few seconds, then `i` and LEFT again: it now asks about 3 minutes back at once (the lag it learned).
   - With a bigger lag (a copy of the scenario file with `lag_s: 240`, passed by path): LEFT goes back to live with "This part isn't in the channel's archive yet: back to live" for 5 s.
   - Space (paused), then switch to another app or tab and back: the bar still shows "Paused" on a black picture; Space plays the programme from the minute you paused.
   - Start over a programme that ends within a few minutes, then `f` towards its end: the next programme plays on ("N min behind live"), with no "The programme has ended" card.
3. **Press these keys for 66e:** on "Lablo Test 1 SMPTE" live, `r` shows the seek bar with "5 min behind live" and "Go live", and the picture jumps back; DOWN, then RIGHT six times (LEFT in Arabic) to "Go live", OK: live again; `i`, then LEFT: a minute back; `f`: live; `r` then `f` at once: nothing; on "Lablo Test FR - Mire" `r` does nothing; Picture → Stretch with Larger text: the row stays inside the bar.
4. **Press these keys for 66d:** OK on "Lablo Test 1 SMPTE"; Space: "Paused", "1 min behind live", "Go live"; Space again: plays from the paused minute; on "Lablo Test FR - Mire", Space twice: live again with "This channel has no catch-up: back to live"; a long pause may bring the screensaver (wanted).
5. **Press these keys for 66c:** "Start over" at the end of the programme's line (RIGHT six times; LEFT in Arabic); OK plays from the programme's start with "N min behind live" and "Go live"; the guide's cell on air of the first row opens "Watch live" / "Start over".
6. **66a (nothing on screen):** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now; a start one minute ago answers `404 Not in the archive yet`.
7. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files. Then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`. After step 34: the runbook web.md "Deploying" checklist.
8. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
9. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows a speed with "Fast enough for 4K".
10. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query is `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
11. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
12. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
13. **On the real TVs (step 66g and what's open since 61):** install today's main on the LG and the Samsung, then open live, the guide (OK on a cell on air of a catch-up channel), Settings and the player once; press PLAY/PAUSE on a live channel twice, then RW, then "Go live"; leave a pause for 10+ minutes and resume; switch to Arabic. A leg does it when a TV answers by itself.
14. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
15. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
16. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
17. **Audio Guidance** on an LG that offers it (part of step 86).
18. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", 66e's "انتقل إلى البث المباشر", 66f's "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر", and (with 67b2) "تعذّر تشغيل هذه القناة هنا. اضغط «موافق» لفتحها."
19. **Release:** `pnpm release:check --no-build`.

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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–189 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
