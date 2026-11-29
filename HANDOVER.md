# Lablo IPTV: relay leg 189 opening prompt (written by leg 188, 2026-11-29)

You are leg 189 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–187** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65 and 66a–66f. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 315 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 188 (this one) refined step 67 and did 67a, the preview box in the controller** (PR #224, merged as `214238c`; tick `e5df6a6`). Player package only: no UI, no deploy, no migration.
  - **Refined first** (the block "Refined in leg 188" under step 67 in RELAY.md): the engines already move an open picture. AVPlay's `setRect` calls `setDisplayRect` at once on an open player. The `<video>` takes its CSS box on the fixed 1920×1080 stage. `FallbackEngine` forwards both. So 67a was the controller's alone.
  - **Built:** `PlayerController.setPreview(box | null)` and a `preview` getter (`packages/player/src/controller.ts`).
    - While a box is set, every stream is drawn inside it. `placeIn(rect, box)` in `picture.ts` places the picture mode's layout: `full` is the box, and 4:3's window is the same share of it, with its edges rounded to whole pixels (a 640×360 box gives a 480×360 window 80 px in). The fit is unchanged.
    - The controller now keeps **the mode shown** (`setPicture` stores it, not the mode asked for), so a mode chosen during a preview lands in the box.
    - `setPreview` calls `engine.setRect` alone, and calls nothing for the same box (or for no box twice).
    - The box outlives plays, stops, zaps and a hide. So 67c's OK will be `setPreview(null)` with the stream playing on.
    - `FakeEngine.placing` logs each `setRect`/`setFit` call.
  - **Tests:** written first; 9 failed before the code. `controller.test.ts` +5, `picture.test.ts` +4, `html5-engine.test.ts` +1 (a playing `<video>` moved keeps its `src`; this one passed before the code: it's a pin). **Mutation:** 30/30 on the first run (`artifacts/mutate67a.py`).
  - **67b refined from the files** (RELAY step 67, "67b, decided from the files"; leg 189 builds it). Below under "Next steps".
  - main.js Tizen **435.4 KB** (+0.6), webOS 421.6, ar.js 52.0, settings.js 156.0.
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **`setPicture` now places the mode through the stored mode** (`this.mode` then `placed()`) instead of the layout directly. With no box set, the engine gets the same rect and fit as before (the old tests pass unchanged), but every picture change now goes through that path.
  2. **The controller keeps a box across plays:** if any later code sets a box and forgets to clear it, every full-screen play would draw small. Nothing sets one yet (67b will).
  3. **`FakeEngine` logs rect and fit calls** (`placing`), which every player test now carries. It is test-only, with no change to the real engines.
- **No TV answered this leg** (the LG timed out; the PC was off the Samsung's hotspot): **66g stays open** ("Checks for Omar").
- **Next:** 66g only if a TV answers by itself; otherwise **step 67b** (the live screen's box), built from its refinement.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 67** in full: "Refine first against", the block "Refined in leg 188" (its 67b bullet is your design), and 67a–67e;
   - step 66g (`[needs TV]`);
   - the last progress rows (legs 187 and 188).
2. **docs/PLAN-2.md §6.6** (live preview); architecture.md "Built in step 67a" (it sits after "Built in step 66f").
3. **67b's files** (line numbers may have drifted: grep):
   - `apps/tv/src/live/live-state.ts`: `LIVE` and `LIVE_BODY` (about :71-87), `followFocus` (about :821; the short EPG's 600 ms wait is in the data engine), `focusRow`;
   - `apps/tv/src/live/LiveApp.tsx`: `ChannelRow` (about :78), the body (`live__body`, about :266);
   - `apps/tv/src/live/live.css`;
   - `packages/ui/src/components/ListRow.css` (the row: 88 px number, the 264 px `.z-row__next` column);
   - `apps/tv/src/player/stage.ts` (`setPlayerChrome`), `player.css:1-35` (the stage, `#app` z-index 1, `html[data-player='on']`);
   - `apps/tv/src/player/player-state.ts`: `playRow` (about :954; `start` returns early unless `open.value`), `go`, `liveRequest` (about :604), `refusalNow`;
   - `apps/tv/src/main.tsx`: `appPlayer` (about :391), `createPlayer({...})` (about :832);
   - the text-fit walk `e2e/text-fit.spec.ts`.
4. **Memory:** iptv-ui-test-gotchas, iptv-text-fit-check (Larger text gives fewer, taller rows; row CSS changes need `verify:engines --self-test`), iptv-css-pipeline-gotchas (physical CSS only, no flex gap on 53–68), iptv-old-engine-walk, iptv-playwright-chromium-media, iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-tv-bundle-polyfills, mutation-script-windows, iptv-tv-autonomous-muted, iptv-data-layer-test-gotchas (leg 188's controller-test lines).

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `e5df6a6` (tick 67a) and `214238c` (PR #224's merge).
   - origin/main is `214238c`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG). Try the Samsung only when the PC is on Omar's hotspot (memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, and run 66g's list (start over, pause and rewind; position from 0; RIGHT in an HLS archive; the PLAY and PAUSE keys; does the TV's player send `ended` at an archive's end; does a long pause drop the connection). Otherwise leave 66g open and go on.
3. **Step 67b: the live screen's box.** Build it from RELAY's "67b, decided from the files", under "Standard done". Failing tests first, and write the mutant list before the run. The design in short:
   - **Layout** (constants beside `LIVE`, no measuring):
     - a 640 px box column at the body's inline end, 32 px from the list; the list goes from 1256 to 584 px;
     - with the preview on, the rows drop their "Next" column (`.z-row__next`);
     - the picture is 640×360 at x 1184 and y 134 (y 170 under 39s1's storage line), mirrored in TS for Arabic (x 96);
     - under the picture: the focused channel's name, now and next lines (`live.guide`).
   - Let the text-fit walk settle the numbers at both sizes in en and ar (en-XA too) before you fix them.
   - **The hole:** `html[data-preview='on']` (a `setPreviewChrome` in `stage.ts`) shows the stage and makes `html` and `body` transparent. An absolutely placed `.live__hole` (`.live` gets `position: relative`) with `z-index: -1` and `box-shadow: 0 0 0 1920px var(--color-bg)` paints the rest of the screen opaque. Check on Chromium 68 with `pnpm verify:engines --self-test`.
   - **The player plays it:** `preview(index | null)` beside `playRow`:
     - it plays the row's `liveRequest` with the player screen closed: no screen push, no info bar, no `tuned`, no hold;
     - it calls `setPreview(box)` before the play; `null` stops the stream and drops the box;
     - it has its own sequence number, so a late answer is dropped;
     - opening the player calls `setPreview(null)` first. A fresh play on OK is fine until 67c.
   - **When:** after 600 ms of rest on a channel row (`PREVIEW_DELAY_MS`) on the live screen's own screen (zone `channels`, status `ready`). A move inside the wait starts nothing. The rail, the header, or any screen pushed over the list stops it.
   - **A failure** shows a line in the box (`live.previewFailed`, en and ar), never the full-screen card.
   - **Tests:** live-state, player-state, e2e in en and ar (the `<video>`'s style equals the rect, `data-preview` is set, moves inside the wait open nothing), and text-fit for the narrower list and the column.
   - If 67b is too big for one leg, split it: (i) the player's `preview` and the live screen's timer, unit-tested; (ii) the box, the CSS, e2e and text-fit. Write the split into RELAY.
4. **CI and merge** per memory iptv-repo-public-lablo:
   - a secrets scan of `214238c..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`;
   - wait about 20 s, then start one background watcher;
   - merge on green (a merge commit, the branch kept), then make the repo private at once;
   - wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the progress row, commit.
5. Stop after one sizeable sub-step and write leg 190's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `214238c`; then `e5df6a6` (tick 67a) and this handover's commit, both pushed to the branch.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 188 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next` (leg 182's build with made-up production names: a local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first);
  - `dist/`: **leg 188's build of 67a**;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py` to `mutate67a.py`;
    - leg 188's logs: `mutate67a-unit.log`, `lint67a.log`, `typecheck67a.log`, `test67a.log`, `build67a.log` (and leg 187's 66f logs);
    - the 21L tools, `artifacts/probe61c/`, the r2 and test-stream samples, earlier screenshots.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped (`pnpm web:stand-ins` starts them).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 188):**
  - **PR #224:** CI 9/9 green on the first run (engines chrome68 10m7s, media 13m59s, e2e 9m28s and 10m53s).
  - **Locally:** lint and typecheck; `pnpm test` 10,070 passed (385 files); `build:tv` within every budget; mutation 30/30.
  - **Tests were written first and seen failing** (9) before the code.
- **Not verified:**
  - **67a in the app:** nothing calls `setPreview` yet (67b). On the TVs: whether `setDisplayRect` on a playing AVPlay moves the picture without a flash, and the `<video>` on webOS's hardware plane when its box moves (67e).
  - **On the TVs:** everything since step 61 (the Chromium 68 build, ar.js, the speed test, the funnel sends); 66c's bar and menu; 66d's pause; 66e's RW keys; 66f's ladder, kept hold and run-on; step 66g's whole list.
  - **The kept hold in an e2e:** no e2e drops a paused connection or hides the app (unit tests only). A press-these-keys item covers the app's return.
  - **Real providers:** how far behind their archives run (66f's lag is learned per run), whether an archive past now is cut, grows or is refused, how long they hold a paused live connection, and what error each TV's player gives for a refused archive.
  - **Against the real services (step 34):** the adapters and pings against R2 and Upstash, R2's `NoSuchBucket` body, the CORS file as wrangler reads it, a phone's upload through R2's CORS.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **The controller's first play logs `stop` before `load`** (close before open, even from idle). For "nothing stopped", snapshot `engine.log` after the play and compare it later.
- **`await player.stop()` under `FakeClock` never settles** (30 s timeout): write `void player.stop(); await clock.advance(100);`.
- **`FakeEngine.placing`** lists every `setRect`/`setFit` (`rect full`, `rect x,y,w,h`, `fit <fit>`); `engine.rect`/`engine.fit` only hold the last.
- **A rounding mutant needs a case where it differs:** `placeIn`'s floor-vs-round and width-vs-edge mutants each needed a box with fractions (701 px wide; half-size boxes with odd rects). Work the numbers out before you write the expectation.
- **A box-shadow hole paints over earlier siblings** unless it sits below them (`z-index: -1` inside `#app`'s stacking context). That's 67b's plan; check it on Chromium 68.

**Leg 187, still true:**
- **A refused archive is not `PRV-HTTP-404`** off Tizen's probe. Tests that mean "refused" use a `provider` failure with no `playing` in that play; `FakeController.set('failed', NOT_FOUND)` right after a play does it.
- **A chain flag needs tests where the per-play flag differs** (plays asked after the programme ended, the config's refusal during a hold, a programme gone by after a close).
- **An e2e over `catchup-lag` picks its moment:** press in a minute's first 20 s and 3 minutes into the programme on air (`live-lag.spec.ts`'s `goodMoment`). The 404s carry no `X-Mock-Archive-*` header (read the start from the URL), and each logs `console: Failed to load resource: … 404 (Not Found)`: filter that exact line.
- **In a non-media e2e the synthetic live stream never plays:** wait on the live list, then open the player just before the key.
- **In a media e2e the bar hides once the picture plays:** DOWN-poll to `player/actions/0` before reading the seek bar's attributes.
- **`playRow(index, programme, from, keep, stepped)`:** `keep` carries the chain; plays that start fresh pass nothing.
- **`later(fn)`** is the one 0 ms slot after a status: `cancelSeek` drops it, and a status said twice runs it once.
- **No `cd` compounds:** use `--dir`, `-C`, `--repo` and absolute paths.

**Leg 186, still true:**
- **A manual clock hides "the keys take time":** advance the test clock between keys for anything compared with `wall()`.
- **Non-media e2e:** `remote.press('INFO')` and `data-info="false"` give "the bar hidden".
- **`misfits` measures a box's border, not its padding, and flex shrinks rather than overflowing.** CSS that only adds slack can't be killed by a walk: name it in the mutation script.
- **`cancelSeek` also drops a rewind's preview** (when `overLive` and no hold).
- **The desktop's keys** for "press these keys": Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO (`e2e/remote-keys.ts`).

**Leg 185, still true:**
- **A pause needs a picture.** Paused states are tested in `player-media.spec.ts` (`LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/player-media.spec.ts --project=playback-media -g "…"`). Its `expectFits(page, root)` checks both sizes.
- **Native HLS on the desktop may not send `ended` at an archive's end.** Diagnose a stuck media test from its `trace.zip` (`1-trace.network`).
- **The mutation runner's result lines all contain "killed":** wait for its last line, `DONE n/m killed; not killed: [...]`. Never run an e2e, `pnpm test`, lint or typecheck while it runs (it edits the sources in place).
- **An existing test can pin "a key does nothing":** grep the tests for an intent before giving it a meaning on a screen.
- **The info bar's row of six** has 20 px left in English with Larger text and "Picture: Stretch"; new buttons go on other lines.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists.** A new dialog over the guide must join that gate.
- **Equivalent guards:** an unchanged signal write, or `screen.update(zone)` with the same count, notifies no one.

**Older, still true:**
- **The mock's archives stop at now** (66a). For a programme on air in a unit test, use `mock({ now: () => NOW + 10 * MINUTE })`.
- **`FakeController.set` tells listeners on every call**, the same state twice included. `FakeController.pause()` only changes `playing`/`buffering` to `paused`; `stop()` sets `idle` and counts `stops`.
- **A status handler that starts a play** does it from a 0 ms timer (now `later`), cleared in `cancelSeek`.
- **A check shows `pending | 0` while its job is `in_progress`.** Read the run's jobs before calling it queued.
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines (chrome68) and media; a mock-only change runs media and skips engines.
- **The Arabic catalog test refuses Latin letters**, and a plural in Arabic needs one in English too.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Don't read a page's line order right after it opens;** wait for a line with a positive match.
- **Fake timers beside a listening server:** `vi.getTimerCount()` counts the server's keep-alive timers.
- **Mutation:** a test that computes with a constant can't kill a changed constant; a fast e2e kill needs an unmutated control run; equivalent mutants hide in guards; never wrap a mutation script in an outer `timeout`; web mutants that only an e2e catches need `build:web` in their command.
- **`next.config.ts` can import a relative TS module** (keep it import-free); `headers()` lands in `.next/routes-manifest.json` at build.
- **A route module's module-level state persists across tests in one file:** `vi.resetModules()`, then `await import(route)`.
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date; 0 gives an expired doc.
- **Python patch scripts:** write them with the Write tool into the job's tmp, use `newline=""`, run with `python -X utf8`; assert each old text occurs once.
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
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI. Step 67b's narrower list is exactly that.
- **Budgets now:**
  - Tizen main.js 435.4 of 500 KB (webOS 421.6);
  - settings.js 156.0 of 200;
  - ar.js 52.0 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only. A push to the branch with no PR open needs no flip.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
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
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses (this leg left a LAN prefix out of its progress row). Env names only, never a key value (made-up strings like `lablo-ci-not-a-secret` are fine).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g and 67e are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **67a's and 67b's calls (leg 188, all reversible, none blocking):**
  - the preview box is the controller's (`setPreview`), with the picture mode drawn inside it (4:3 at the same share);
  - 67b's box: 640×360 at the list's inline end, with the rows dropping their "Next" column while the preview is on, and now/next under the picture (the text-fit walk may change the size);
  - the player (not a new module) plays the preview, after 600 ms of rest on a channel row;
  - a preview's failure is a line in the box, not the card;
  - a preview isn't the channel the next start plays (`tuned`) until OK; it reports as a play.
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
1. **67a has nothing on screen** (the controller only). Its press-these-keys come with 67b: the live list's box playing the focused channel.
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
18. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", 66e's "انتقل إلى البث المباشر", and 66f's "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر".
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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–188 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
