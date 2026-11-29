# Lablo IPTV: relay leg 184 opening prompt (written by leg 183, 2026-11-29)

You are leg 184 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–182** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 265 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 183 (this one) refined step 66 and did 66a and 66b.** Mock and player code only: no deploy, no migration.
  - **Step 66 refined** (the block "Refined in leg 183" under step 66 in RELAY.md): the line references checked, 66a's shape, and what 66b–66f need (e2e specs, text-fit looks, where pause goes).
  - **66a, the mock's archive of a programme on air** (PR #218, merged as `729848c`; tick `ea5119f`):
    - the archive serves only what has aired: a catch-up window past now is cut at now (TS shorter; HLS listed to there, with `#EXT-X-ENDLIST`: a snapshot);
    - the fault **`catchup-lag`** (`lag_s`, positional: `?mock_fault=catchup-lag:120`) cuts at now − lag. A start inside the lag answers **404 `Not in the archive yet`**; live never lags;
    - **`X-Mock-Archive-End`** (CORS-exposed) says where the served part ends. `X-Mock-Archive-Duration` stays the asked length;
    - scenario **`catchup-lag`** (120 s), the runbook's rows, architecture.md "Built in step 66a";
    - tests in `faults.test.ts`, `streams.test.ts`, and `test/core-mock.test.ts` ("catch-up of a programme on air": core's URLs in every mode against a mock 10 minutes into the slot). Mutation 21/21.
  - **66b, start over in the data and the player** (PR #219, merged as `79ec15a`; tick `4ecab11`):
    - `inArchive` (`apps/tv/src/player/catchup.ts`) holds a programme that has **started**, gone by or on air; `canWatchFromStart` follows. The guide's catch-up marks keep their own ended-only check (`GuideGrid.tsx:104`). The guide's OK on the cell on air still plays live: that is 66c's to change;
    - `player-state.ts`: **`askedOnAir`** is set per play (the programme was on air when the play was asked for). On `ended` more than a minute short of the programme's end, no end card shows; a 0 ms timer (dropped in `cancelSeek`) runs **`onward`**:
      - **live** (`go(index)`) when it stopped within **`LIVE_EDGE_MS` = 2 min** of now, or when that play gave under a minute;
      - otherwise **on from the minute it stopped** (a new URL, as a seek);
    - **the end card is unchanged** at the programme's last minute, and for an archive asked for after its programme ended;
    - tests in `catchup.test.ts` and `player-state.test.ts` (+5, the describe "start over, a programme on air from its archive"). Mutation 17/17. main.js (Tizen) **428.5 KB** (+0.4).
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **`inArchive` now accepts programmes on air.** Every caller that meant "gone by" now also gets "on air". Today that is only the guide's `onSelect` (which plays the cell on air live first) and `canWatchFromStart` (tests only). A new caller must not assume "ended".
  2. **A start over's archive end never shows the end card when it stops short**: it goes live, or plays on. A provider whose archive stops short of an on-air programme for another reason (a broken recording) therefore plays on once, then goes live after a play of under a minute. It is checked against the fake controller only; the real path needs 66c's buttons.
  3. **The mock's archives now stop at now.** Any test that asked for a window into the future and read its body length or label now sees less. All of CI passed (9/9 on both PRs).
- **Next: step 66c** (Start over in the UI: the live info bar's button, and the guide's menu on the cell on air). Refine first against the files below, then build under "Standard done".

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 66** (phase 13): its "Refine first against" list, **leg 183's "Refined" block** (66c's e2e and text-fit needs are written there), 66b's refinement, and the 66c/66d/66e lines;
   - the last two progress rows (leg 183).
2. **docs/PLAN-2.md §6.5**; architecture.md "Built in step 25a", "Built in step 25d", "Built in step 66a" and "Built in step 66b".
3. **66c's files:**
   - `apps/tv/src/player/player-state.ts`: `CHANNEL_ACTIONS` (:501, the info bar's buttons: previous, tracks, stats, picture, favourite, edit), `ACTIONS` (:486), `catchup(index, programme)`, `go`, `playRow`;
   - `apps/tv/src/player/PlayerScreen.tsx` (the info bar, `SeekBar`);
   - how the live info bar knows the programme on air (`EpgNowNext`, the `programmeAt` option);
   - `apps/tv/src/guide/guide-state.ts` `onSelect` (:529-553) and `ProgrammeDialog.tsx` / `programme-details.ts` (the details' buttons, "From the start");
   - the catalogs (`apps/tv/src/i18n/`): new strings in en and ar;
   - e2e: `guide-catchup.spec.ts` (25a's flow: archive answers recorded by an `onResponse` hook), `player.spec.ts`, `text-fit.spec.ts` (the walk's guide and player steps).
4. **Memory:** iptv-mock-provider-gotchas (leg 183: on air needs NOW + 10 min; channels without archive are 104 and 107–111), iptv-ui-test-gotchas (leg 183's timer lesson), iptv-text-fit-check, iptv-player-settings-rows (if a row is added), iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-tv-bundle-polyfills (main-safe code at 68), mutation-script-windows.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `4ecab11` (tick 66b) and `79ec15a` (PR #219's merge).
   - origin/main is `79ec15a`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 66c: refine first** (write a "Refined in leg 184" block into 66c):
   - where "Start over" sits among `CHANNEL_ACTIONS` (a 7th button changes `ACTIONS`, the index constants and every test pinning them; or it replaces nothing and shows only when the programme on air can start over: decide);
   - what the info bar needs to know the programme on air and whether the channel has catch-up (`archiveDays(row)`, `canWatchFromStart`);
   - the guide's cell on air: OK opens a small menu (Watch live / Start over) only on a channel with catch-up, and plays at once on one without (110 in e2e);
   - the strings (en, ar; Arabic with no Latin letters).
3. **Build 66c** under "Standard done":
   - failing tests first, *run* before the code;
   - the mutant list written first (copy `artifacts/mutate66b.py`'s shape: the runner `mutate63a.py` through importlib);
   - e2e `e2e/live-start-over.spec.ts` in en and ar (the mock at `now: () => Date.now()`; the archive held in the page with `page.route('**/timeshift/**', …)` so the player stays "Connecting…"; check `X-Mock-Archive-Start` = the programme's start);
   - text-fit: the guide's menu as `look('guide-now-menu')`, and check `look('player')` shows the new button;
   - a "press these keys" list for Omar.
4. **CI and merge** per memory iptv-repo-public-lablo:
   - a secrets scan of `79ec15a..HEAD`, then make the repo public, wait about 30 s, push, `gh pr create`;
   - wait about 20 s, then one background watcher;
   - merge on green (a merge commit, branch kept), and make the repo private again at once;
   - wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the row, commit.
5. **Then 66d** if the leg is light; otherwise write leg 185's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `79ec15a`. Local, then pushed with the handover: `4ecab11` (tick 66b), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 183 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next`: leg 182's build, made with the made-up production names, so its `/p` policy names a made-up R2 origin. A local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first;
  - `dist/`: **leg 183's build of 66b**;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py`, `mutate64b.py`, `mutate65a.py`, `mutate65b.py`, `mutate66a.py`, `mutate66b.py`;
    - the logs `mutate66a-unit.log`, `mutate66b-unit.log`, `verify66a-test.log`, `verify66b-test.log`, `build66b.log`;
    - the 21L tools, `artifacts/probe61c/`, the r2 and test-stream samples, screenshots.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped (`pnpm web:stand-ins` starts them).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 183):**
  - **PR #218:** CI 9/9 green on the first run (e2e 10m28s and 9m56s, media 11m51s; engines skipped for a mock-only change).
  - **PR #219:** CI 9/9 green on the first run (engines chrome68 10m53s, media 12m11s, e2e 9m9s and 9m33s).
  - **Locally:** lint and typecheck; `pnpm test` 9,989 passed after 66a and 9,995 after 66b, none failed; `build:tv` within every budget; mutation 21/21 (66a) and 17/17 (66b).
  - **Tests were written first and seen failing** before the code: 6 failures for 66a, 5 for 66b.
- **Not verified:**
  - **Start over on screen:** nothing can start over yet (66c). The archive's end (live, or on from where it stopped) is checked only against the fake controller.
  - **Real providers:** how far behind their archives of a programme on air run (PLAN-2's risk), and whether an archive past now is cut (as the mock does now), grows, or is refused.
  - **On the TVs:** everything since step 61 (the Chromium 68 build, ar.js, the speed test, the funnel sends); step 66g's start over, pause and rewind, with step 41's catch-up list.
  - **Against the real services (step 34):** the adapters and pings against R2 and Upstash, R2's `NoSuchBucket` body, the CORS file as wrangler reads it, a phone's upload through R2's CORS.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **The mock's archives stop at now** (66a). For a programme on air in a test, the pinned NOW (12:00) starts a new slot on every channel: use `mock({ now: () => NOW + 10 * MINUTE })`. The placeholder archive's label ends with 0xFF padding: match `dur=60(?!\d)`, not `dur=60 `.
- **`FakeController.set` tells listeners on every call**, the same state twice included. A "schedule once" guard looks equivalent to mutation until a test sends the state twice, then closes and checks `clock.pending()` is 0.
- **A status handler that starts a play** does it from a 0 ms timer (`timers.set(fn, 0)`), cleared in `cancelSeek`, not inside the controller's callback.
- **A check shows `pending | 0` while its job is `in_progress`.** Read the run's jobs (`gh api …/actions/runs/<id>/jobs`) before calling it queued.
- **CI scope:** a mock-only change runs media and skips engines; an `apps/tv/src/player` change runs engines (chrome68) and media.
- **Overlapping CI worked again:** 66b's tests and code were built and mutated while 66a's CI ran. Its RELAY refinement waited until after 66a's tick commit, so the two RELAY.md edits stayed in separate commits.

**Older, still true:**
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
- **Python patch scripts:** write them with the Write tool into the job's tmp, use `newline=""`, run with `python -X utf8`. Heredoc patches break on TS template literals and `\n`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed** (`crypto-vectors.spec.ts`, `tv-bundle.spec.ts` read `dist/`).
- **`search-throttled` can flake on CI:** rerun once.
- **A calibrated budget must sit below CI's 3× too** (memory timing-budgets-calibrated).
- **`gh pr merge` can get a GraphQL 500 and not merge.** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works. (It merged first time on both PRs this leg.)
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`.
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Math.floor`.
  - Write ES2019, with UI text from the catalogs. (`apps/web` runs on Node: none of this applies there.)
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never mutate app sources while e2e runs.
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone before blaming a change.
- **TS 5.7+ `Uint8Array<ArrayBufferLike>` isn't a `BodyInit`:** cast `as Uint8Array<ArrayBuffer>`.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI.
- **Budgets now:**
  - Tizen main.js 428.5 of 500 KB (webOS 414.7);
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
  - CI has 9 checks, about 12–13 min. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`. Use `gh run rerun <run> --failed` once the whole run is done.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.4 GB free this leg).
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
1. **66a (nothing on screen):** run `pnpm mock --scenario catchup-lag`. In another terminal, `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` (two hours from the last full hour, so past now) shows `X-Mock-Archive-End` (epoch s) two minutes before now. A start one minute ago answers `404 Not in the archive yet`.
2. **66b (nothing on screen until 66c):** no keys yet; 66c's list will cover start over.
3. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files; `pnpm build:web`, then `pnpm --filter @lablo/web start`, and http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`. After step 34: the runbook web.md "Deploying" checklist, top to bottom.
4. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
5. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows "Checking…", "Measuring…" with a bar, then a speed and "Fast enough for 4K"; with `?kbps=1000` on the file's link, about 8 s of bar, then "Too slow for smooth video".
6. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query: `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
7. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
8. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
9. **The Chromium 68 build, ar.js and the speed line on the real TVs:** install today's main on the LG and the Samsung; open live, the guide, Settings and the player once; switch to Arabic. A leg does it when a TV answers by itself.
10. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
11. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
12. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
13. **Audio Guidance** on an LG that offers it (part of step 86).
14. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read, including 64b's speed words.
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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–183 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
