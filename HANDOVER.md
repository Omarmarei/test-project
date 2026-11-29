# Lablo IPTV: relay leg 188 opening prompt (written by leg 187, 2026-11-29)

You are leg 188 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–186** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65 and 66a–66e. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 300 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 187 (this one) refined and did 66f, catch-up from live: its edge cases** (PR #223, merged as `c061f61`; tick `db3c5d5`). TV app code only: no deploy, no migration.
  - **Refined first** (the block "Refined in leg 187" under 66f in RELAY.md).
  - **A refused archive rarely says 404.** Only Tizen's redirect probe makes `PRV-HTTP-404`, and it skips sources remembered as `none`. The `<video>` says `network` (`PRV-UNREACHABLE` after the ladder), or `unsupported` where the container can't play. So **a refusal** is a catch-up from live that **fails before its first frame** (`framed`) with a `provider` failure that isn't the account's (`PRV-AUTH`, `PRV-EXPIRED`, `PRV-BLOCKED`, `PRV-MAX-CONNECTIONS`). It comes after the controller's own ladder gave up.
  - **"Came from live" is a chain** (`liveChain`): asked while its programme was on air, and kept by every play that carries it on (`playRow`'s `keep`: a seek by URL, 66b's play-on, the run-on, a step back, a hold's resume). "Behind live", "Go live" and the live edge read it. `askedOnAir` stays per play (66b's cut archive).
  - **The ladder** (`stepBack`): within `NEWEST_MS` (10 min) of now, not already a step back, with a minute earlier still in the programme: **one minute further back**, once per ask. Otherwise, or refused again: **live with the hint** `notYet` (`player.notYet`: en "This part isn't in the channel's archive yet: back to live", ar "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر"), for `INFO_MS`.
  - **The lag per source** (`lags`, for the app's run; not kv, not `SourceFacts`): each refusal in the newest minutes teaches "at least this far behind plus a minute". Later catch-ups nearer now start at now − lag cut down (never before their programme). The source's live edge (`edge()`) is the larger of `LIVE_EDGE_MS` and its lag.
  - **A hold with catch-up outlives its stream:** when the controller leaves `paused` by itself (a dropped connection, the app's return, a failure; not the blocklist's refusal), the player stops the stream and keeps the hold (`holding` signal: the seek bar's "Paused", since the state is `idle`; the bar stays up). Resume plays the archive from the pause minute. A plain hold ends as 66d's did. The config's refusal and a close end a hold.
  - **The run-on** (`runOn`): a play of the chain ending at its programme's last minute plays the next programme (`programmeAt`) from its start; live when that end is within the edge; 25d's card with no next programme or without `programmeAt`.
  - **A reconnect near now goes live** (the desktop's native HLS stalls at an archive's end without `ended`; the controller reconnects after 20 s).
  - **Unknown catch-up days** (`archiveDays` `Infinity`): work as known days (tests pin start over and the hold); refusals end live with the hint.
  - **Tests:** written first and run failing (9); `player-state.test.ts` +11 (9, then 2 more from mutation survivors, and the kept-hold test extended), 66d's "leaves the pause by itself" now covers plain holds; `catchup.test.ts` +1. **Mutation** 55/55 (`artifacts/mutate66f.py`; 48/56 first, the 8 survivors found real gaps, one equivalent named). **e2e** `live-lag.spec.ts` (new; en, ar; 4/4) and `player-media.spec.ts`'s step back with its picture (en, ar).
  - main.js Tizen **434.8 KB** (+1.8), webOS 421.1, ar.js 52.0.
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **A catch-up from live that fails before its first frame no longer shows the error card:** it steps a minute back once, then goes live with the hint. A real stream fault in the newest minutes now looks like "not in the archive yet" instead of a card.
  2. **A hold with catch-up stops its stream when the controller reconnects or fails by itself** (and on the app's return): the picture goes black under a "Paused" bar until resume. Before, the app's return reopened the channel live.
  3. **The lag learned per source moves later catch-ups further back** (a resume after a short pause can replay up to a few minutes), and widens that source's live edge for the app's run.
- **No TV answered this leg** (the LG timed out; the PC was on 192.168.1.x, off the Samsung's hotspot): **66g stays open** ("Checks for Omar").
- **Next:** 66g only if a TV answers by itself; otherwise **step 67** (live preview while browsing), refine first.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 66g** (`[needs TV]`) and **step 67** (phase 13: "Refine first against" and 67a–67e);
   - the last progress rows (legs 186 and 187).
2. **docs/PLAN-2.md §6.6** (live preview: design, TV checks, risks); architecture.md "Built in step 66a" through "Built in step 66f", and ADR-004.
3. **Step 67's files** (its "Refine first against" list): `packages/player/src/engine.ts:202` (`setRect`), `controller.ts` (`setPicture`, about :658-662), `html5-engine.ts:265-278`; `packages/platform-tizen/src/avplay-engine.ts:552-556`; `apps/tv/src/player/stage.ts`, `player.css:9-34`; the Lab's box (`apps/tv/src/lab/lab.css:324-341`, `avplay-player.ts:273`); `live-state.ts`. Line numbers may have drifted: grep.
4. **Memory:** iptv-ui-test-gotchas, iptv-text-fit-check, iptv-playwright-chromium-media (leg 187: a 404 archive is `network`/`unsupported`), iptv-mock-provider-gotchas (leg 187: a `catchup-lag` e2e picks its moment), iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-tv-bundle-polyfills, iptv-css-pipeline-gotchas (physical CSS only, no flex gap on 53–68), mutation-script-windows, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `db3c5d5` (tick 66f) and `c061f61` (PR #223's merge).
   - origin/main is `c061f61`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG); the Samsung only when the PC is on Omar's hotspot (10.157.168.x; memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, and run 66g's list (start over, pause and rewind; position from 0; RIGHT in an HLS archive; the PLAY and PAUSE keys; does the TV's player send `ended` at an archive's end; does a long pause drop the connection). Otherwise leave 66g open and go on.
3. **Step 67: refine first** (write a "Refined in leg 188" block into step 67). Decide, from the files:
   - how the preview rect sits beside the picture mode in the controller (67a), and whether a rect change reopens the stream on each engine (AVPlay `setDisplayRect`, the `<video>`'s box);
   - the live screen's box and its transparent hole (`html[data-preview]`), the narrower list, and the text-fit consequences (67b);
   - the debounce, the provider's single connection (close before open), and what never previews (locked, adult, radio) (67c/67d).
   Then build **67a** under "Standard done" (the controller with the fake engine): failing tests first, the mutant list written before the run.
4. **CI and merge** per memory iptv-repo-public-lablo: a secrets scan of `c061f61..HEAD`, make the repo public, wait about 30 s, push, `gh pr create`; wait about 20 s, then one background watcher; merge on green (a merge commit, branch kept); make the repo private at once; wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the row, commit.
5. Stop after one sizeable sub-step and write leg 189's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `c061f61`; then `db3c5d5` (tick 66f) and this handover's commit, both pushed to the branch.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 187 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next` (leg 182's build with made-up production names: a local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first);
  - `dist/`: **leg 187's build of 66f**;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py` to `mutate66f.py`;
    - the logs `mutate66f-unit.log`, `mutate66f-survivors.log`, `verify66f-test.log`, `build66f.log`, `lint66f.log`, `typecheck66f.log`, `e2e66f-lag.log`, `e2e66f-media.log`, `e2e66f-media2.log`, `e2e66f-related.log`, `textfit66f.log`;
    - screenshots `live-lag-{en,ar}.png`, `player-live-stepped-{en,ar}.png`;
    - the 21L tools, `artifacts/probe61c/`, the r2 and test-stream samples.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped (`pnpm web:stand-ins` starts them).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 187):**
  - **PR #223:** CI 9/9 green on the first run (engines chrome68 9m25s, media 13m51s, e2e 8m24s and 12m9s).
  - **Locally:** lint and typecheck; `pnpm test` 10,060 passed (385 files); `live-lag.spec.ts` 4/4; related e2e 41/41 (live-rewind, live-start-over, player, guide-catchup-seek, guide-catchup, clock-guide-key, hello, live-lag); media 6/6 (66d, 66e, 66f in en and ar); text-fit 4/4; `build:tv` within every budget; mutation 55/55.
  - **Tests were written first and seen failing** (9) before the code.
  - **Looked at:** the hint over the live bar in en and ar (synthetic), and the step back's real picture with "2 min behind live" and "Go live" (ar).
- **Not verified:**
  - **On the TVs:** everything since step 61 (the Chromium 68 build, ar.js, the speed test, the funnel sends); 66c's bar and menu; 66d's pause; 66e's RW keys; 66f's ladder, kept hold and run-on; step 66g's whole list.
  - **The kept hold in an e2e:** no e2e drops a paused connection or hides the app (unit tests only). A press-these-keys item covers the app's return.
  - **Real providers:** how far behind their archives run (66f's lag is learned per run), whether an archive past now is cut, grows or is refused, how long they hold a paused live connection, and what error each TV's player gives for a refused archive.
  - **Against the real services (step 34):** the adapters and pings against R2 and Upstash, R2's `NoSuchBucket` body, the CORS file as wrangler reads it, a phone's upload through R2's CORS.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A refused archive is not `PRV-HTTP-404`** off Tizen's probe (above). Tests that mean "refused" use a `provider` failure with no `playing` in that play; `FakeController.set('failed', NOT_FOUND)` right after a play does it.
- **A chain flag needs tests where the per-play flag differs.** The 8 mutation survivors were all plays asked after the programme ended (a hold resumed, a play-on, a seek near now, a short archive), the config's refusal during a hold, and a programme gone by after a close. Write those cases first next time.
- **An e2e over `catchup-lag` picks its moment:** press in a minute's first 20 s and 3 minutes into the programme on air (`live-lag.spec.ts`'s `goodMoment`), else the ladder's later retries cross the lag. The 404s carry no `X-Mock-Archive-*` header (read the start from the URL), and each logs `console: Failed to load resource: … 404 (Not Found)`: filter that exact line.
- **In a non-media e2e the synthetic live stream never plays:** wait on the live list, then open the player just before the key.
- **In a media e2e the bar hides once the picture plays:** DOWN-poll to `player/actions/0` before reading the seek bar's attributes.
- **`playRow(index, programme, from, keep, stepped)`:** `keep` carries the chain (or the hold's/rewind's over the live stream: `chained = keep && (liveChain || overLive)`, computed before the resets). Plays that start fresh (live, a zap, the guide's catch-up, start over, the card's "Try again") pass nothing.
- **`later(fn)`** is the one 0 ms slot after a status (66b's play-on, the step back, the run-on, a reconnect near now): `cancelSeek` drops it, and a status said twice runs it once.
- **No `cd` compounds:** one slipped again (`cd "<wt>" 2>/dev/null; gh pr create …`) and moved the session's working directory into the worktree. Use `--dir`, `-C`, `--repo` and absolute paths.

**Leg 186, still true:**
- **A manual clock hides "the keys take time":** advance the test clock between keys for anything compared with `wall()`.
- **Non-media e2e:** `remote.press('INFO')` and `data-info="false"` give "the bar hidden".
- **`misfits` measures a box's border, not its padding, and flex shrinks rather than overflowing.** The walk's `inBar()` checks the bar's padding and the pencil's square. CSS that only adds slack can't be killed by a walk: name it in the mutation script.
- **`cancelSeek` also drops a rewind's preview** (when `overLive` and no hold). `playRow` clears the hold and `overLive` before its `cancelSeek`.
- **The desktop's keys** for "press these keys": Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO (`e2e/remote-keys.ts`).

**Leg 185, still true:**
- **A pause needs a picture.** Paused states are tested in `player-media.spec.ts` (`LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/player-media.spec.ts --project=playback-media -g "…"`). Its `expectFits(page, root)` checks both sizes by setting `data-large-text="on"` on `<html>`.
- **Native HLS on the desktop may not send `ended` at an archive's end** (66f's reconnect-near-now covers the live edge). Diagnose a stuck media test from its `trace.zip` (`1-trace.network`).
- **The mutation runner's result lines all contain "killed":** wait for its last line, `DONE n/m killed; not killed: [...]`. Never run an e2e or `pnpm test` while it runs (it edits the sources in place).
- **An existing test can pin "a key does nothing":** grep the tests for an intent before giving it a meaning on a screen.
- **The info bar's row of six** has 20 px left in English with Larger text and "Picture: Stretch"; new buttons go on other lines.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists.** A new dialog over the guide must join that gate.
- **Equivalent guards:** an unchanged signal write, or `screen.update(zone)` with the same count, notifies no one.

**Older, still true:**
- **The mock's archives stop at now** (66a). For a programme on air in a unit test, use `mock({ now: () => NOW + 10 * MINUTE })`.
- **`FakeController.set` tells listeners on every call**, the same state twice included. `FakeController.pause()` only changes `playing`/`buffering` to `paused`; `stop()` sets `idle` and counts `stops`.
- **A status handler that starts a play** does it from a 0 ms timer (now `later`), cleared in `cancelSeek`.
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
- **Python patch scripts:** write them with the Write tool into the job's tmp, use `newline=""`, run with `python -X utf8`; assert each old text occurs once.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e runs.
- **A calibrated budget must sit below CI's 3× too.**
- **`gh pr merge` can get a GraphQL 500 and not merge:** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works.
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`.
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Math.floor`/`max`, `Map`, Preact `effect`/`computed`.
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
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI. Step 67b's narrower list is exactly that.
- **Budgets now:**
  - Tizen main.js 434.8 of 500 KB (webOS 421.1);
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
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.3 GB free this leg).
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
- **66f's calls (leg 187, all reversible, none blocking):**
  - a refusal is any `provider` failure (not the account's) before a first frame, not just a 404;
  - the newest minutes are 10 minutes (`NEWEST_MS`); one step back per ask;
  - the lag per source lives in the player for the app's run (not saved);
  - a hold with catch-up keeps its pause minute through a dropped connection and the app's return, with a black picture until resume;
  - the run-on goes live when the programme's end is within the edge, and shows the end card without a next programme;
  - the hint's words ("This part isn't in the channel's archive yet: back to live") need Omar's or a native reader's eye in Arabic.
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
- **Start over's live edge** (66b, the seeks' since 66e, and the minimum since 66f's lag): 2 minutes (`LIVE_EDGE_MS`). Constants; Omar can change them.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung);
  - the `tv-data-engine-extras` test's real timers (fake timers, or wait for the call), if it flakes again.

## Checks for Omar
1. **Press these keys for 66f.**
   - **Setup:** `pnpm mock:media` once, then `pnpm mock --scenario catchup-lag` and `pnpm dev`; add the mock's Xtream login as onboarding offers it; Arabic with `?locale=ar-SA`.
   - **Keys:** `r` is RW, `f` is FF, `i` is INFO, Space is PLAY/PAUSE.
   - On "Lablo Test 1 SMPTE" playing live, in the first half of a minute: `i` (the bar hides), then LEFT. After a few seconds the picture plays from about 2–3 minutes back ("2 min behind live", "Go live"), with no error card: the minute a minute back was refused, and the player stepped back.
   - Back to live (`f` or "Go live"), wait a few seconds, then `i` and LEFT again: it now asks about 3 minutes back at once (the lag it learned).
   - Run `pnpm mock --scenario catchup-lag` with a bigger lag instead (copy the scenario file with `lag_s: 240` and pass its path): LEFT then goes back to live with "This part isn't in the channel's archive yet: back to live" for 5 s.
   - Space (paused), then switch to another app or tab and back: the bar still shows "Paused" on a black picture; Space plays the programme from the minute you paused.
   - Start over a programme that ends within a few minutes, then `f` towards its end: when it reaches the end, the next programme plays on ("N min behind live"), with no "The programme has ended" card.
2. **Press these keys for 66e:** on "Lablo Test 1 SMPTE" live, `r` shows the seek bar with "5 min behind live" and "Go live", and the picture jumps back; DOWN, then RIGHT six times (LEFT in Arabic) to "Go live", OK: live again; `i`, then LEFT: a minute back; `f`: live; `r` then `f` at once: nothing; on "Lablo Test FR - Mire" `r` does nothing; Picture → Stretch with Larger text: the row stays inside the bar.
3. **Press these keys for 66d:** OK on "Lablo Test 1 SMPTE"; Space: "Paused", "1 min behind live", "Go live"; Space again: plays from the paused minute; on "Lablo Test FR - Mire", Space twice: live again with "This channel has no catch-up: back to live"; a long pause may bring the screensaver (wanted).
4. **Press these keys for 66c:** "Start over" at the end of the programme's line (RIGHT six times; LEFT in Arabic); OK plays from the programme's start with "N min behind live" and "Go live"; the guide's cell on air of the first row opens "Watch live" / "Start over".
5. **66a (nothing on screen):** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now; a start one minute ago answers `404 Not in the archive yet`.
6. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files. Then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`. After step 34: the runbook web.md "Deploying" checklist.
7. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
8. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows a speed with "Fast enough for 4K".
9. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query is `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
10. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
11. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
12. **On the real TVs (step 66g and what's open since 61):** install today's main on the LG and the Samsung, then open live, the guide (OK on a cell on air of a catch-up channel), Settings and the player once; press PLAY/PAUSE on a live channel twice, then RW, then "Go live"; leave a pause for 10+ minutes and resume; switch to Arabic. A leg does it when a TV answers by itself.
13. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
14. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
15. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
16. **Audio Guidance** on an LG that offers it (part of step 86).
17. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", 66e's "انتقل إلى البث المباشر", and 66f's "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر".
18. **Release:** `pnpm release:check --no-build`.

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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–187 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
