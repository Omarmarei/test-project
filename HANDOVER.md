# Lablo IPTV: relay leg 194 opening prompt (written by leg 193, 2026-11-29)

You are leg 194 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–192** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a, 67b and 67c. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 340 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 193 (this one) refined step 67d, split it, and finished 67d1** (the live preview at scale, PLAN-2 §6.6):
  - **Refined** (RELAY's block "Refined in leg 193" under 67d): 67d1 is the tests at scale; 67d2 is "a preview left resting" (an open call since leg 190, with leg 193's proposal written into the step). Two reversible calls: previews keep the whole retry ladder, and still report `play_result`.
  - **67d1 built and merged:** PR #229 as `5b71d25`, green on the first run. **Tests only, no app code changed.**
    - live-state: a seeded walk of 300 keys over 1,205 channels, with chunk reads held and released mid-rest, checked against an oracle built from the focus's segments; plus rows reached before their chunk, new rows while a preview plays, a row left for the rail.
    - controller: fifty random preview moves (slow close, leaky engine): close before open, nothing loaded or shown after a stop.
    - `e2e/live-preview-scale.spec.ts` (en, ar): 5,000 channels, an account at `max_connections: 1`, endless live streams. The provider sees only the rested rows' streams, one at a time; none is refused; nothing plays behind the rail.
    - Mutation: unit 8/9, then 9/9; e2e 3/4, then 4/4. `pnpm test` 10,147 passed.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **No TV answered** (the LG timed out; the PC is on 192.168.1.x, not the Samsung's hotspot): **66g and 67e stay open.**
- **Next: step 67d2, "A preview left resting"** (refine first, then build).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 67** in full, especially 67d: "Refined in leg 193", 67d1's "Built in leg 193", and **67d2's proposal**;
   - 67e (`[needs TV]`), 66g (`[needs TV]`);
   - the last progress rows (legs 192 and 193).
2. **docs/PLAN-2.md §6.6** (risks: provider connection limits); architecture.md "Built in step 67b1", "67b2", "67c1", "67c2" and "Tested at scale in step 67d1".
3. **For 67d2** (grep; line numbers drift):
   - `apps/tv/src/player/watch-guard.ts`: "Still watching?" (`STILL_HOURS`, `DEFAULT_STILL_HOURS` 4, `count()` runs only while the player is open, `hidden()`/`visible()`);
   - `apps/tv/src/player/player-state.ts`: `guard` (built with `hours: options.stillHours`), `stillHours`, `activity()` (every key), `preview`, `endPreview`, `keptRow`, the lifecycle hook (`guard.hidden()`/`visible()`);
   - `apps/tv/src/live/live-state.ts`: `followPreview`, `keepPreview`, `endPreview`, `previewOn`, `previewChanged`, `activity()` (`engine.noteActivity()`);
   - `apps/tv/src/live/LiveApp.tsx`: `PreviewColumn` (its `live-preview-failed` line is the pattern for a new line), `connectRemote`'s `onIntent` (`live.activity()`, `player.activity()`);
   - `apps/tv/src/main.tsx`: `previewRow`, `alertKey`, the `keep` option;
   - `packages/player/src/controller.ts`: `screenSaver` (allowed once idle);
   - `e2e/live-preview.spec.ts` (`streams`, `videoSrc`), `e2e/still-watching.spec.ts` (how it fakes hours), `e2e/text-fit.spec.ts`.
4. **Memory:** iptv-ui-test-gotchas (legs 190–193), iptv-mock-provider-gotchas (leg 193), iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, mutation-script-windows, iptv-tv-bundle-polyfills, iptv-text-fit-check, iptv-i18n-on-demand, iptv-tv-autonomous-muted, iptv-relay-overlap-ci.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `44db51b`, `5b71d25`, `67ce662`.
   - `origin/main` is `5b71d25`; `origin/relay/iptv-20261101-214120` is `67ce662` (the two docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g/67e, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, and run 66g's list, then 67e's box checks (the box's place and size, black flashes on OK and Back, the 4:3 mode, moving fast), 67c1's OK/Back on AVPlay and webOS's `<video>` plane, and 67c2's off switch. Otherwise go on.
3. **Step 67d2: refine first, and write what it decides into the step.** Leg 193's proposal (RELAY, under 67d2):
   - A preview, or a stream kept after Back, ends after the "Still watching?" hours with no key ("Never": it never ends). No prompt.
   - The box goes back to a panel with a line, and the next key starts the focused channel's wait again.
   - It frees the provider's connection and lets the screensaver back (the controller allows it once idle).
   - **Questions for refine:**
     - **Where the count lives.** Leg 193 leans to live-state: it owns when a preview plays, has `activity()` and its timers, and keeps `previewKey` so new data doesn't restart anything. It needs the hours as an option read at arm time (main passes `() => player.stillHours.value`, the player made after the live screen). Player-state's `guard` is the other place: it has the hours, but then the list must hear of the end.
     - **What re-arms the count:** each key (`activity()`), a preview turning on, Back's keep, a change of the hours.
     - **The app hidden and back:** stop the count on hide and restart it on show, as `watch-guard` does, so a timer that fell due while hidden doesn't end a preview at once. live-state has no lifecycle hook today.
     - **The line's words** (en and ar, a catalog key beside `live.previewFailed`), and whether the column says why ("Paused after a while with no key. Press any key to play it again."). Arabic needs a plural only if hours show.
     - **Which key brings it back:** any key, or only a move. Any key means the focused channel's wait (`previewChanged`) on the next key.
   - **Tests to plan:**
     - unit (live-state with the manual timers: the count from the preview's start, re-armed by keys, "Never", a changed hours value, Back's keep counted, hidden and back);
     - e2e (en and ar: shorten the hours the way still-watching.spec does, or use a test hook; the line shows, no stream asked after the end, a key brings it back after 600 ms);
     - text-fit for the line at both sizes;
     - mutation with the list written first; a press-these-keys list.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `5b71d25..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`; wait about 20 s, check the checks show as pending, then start one background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`) and the trace (`gh run download <run> --name playwright-report-N`); a known flake (memory iptv-ci-media-ffmpeg-apt): `gh run rerun <run> --failed` while public;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick the step, add the leg's row, commit.
   - **The 3 riskiest changes** go in the final report (standing merge rule).
5. **After 67d2:** tick 67d. 67e is `[needs TV]` (skip without a TV). Then **step 68** (phase 14: Reminders and Follow my team, 7 legs, PLAN-2 §6.7).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `44db51b` (RELAY tick 67d1, leg 193's row) on `5b71d25` (PR #229's merge) on `67ce662` (67d1) on `1559e4f` (leg 192's handover).
  - The remote branch is at `67ce662`; `origin/main` at `5b71d25`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 193 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first);
  - `dist/`: leg 192's build of 67c2 (app code unchanged since);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate67d1.py`, `mutate67d1-list.md` (with results), `mutate67d1-unit.log`, `mutate67d1-e2e.log`;
    - leg 193's logs: `e2e67d1-scale.log`, `test67d1.log`, `lint67d1.log`, `typecheck67d1.log`;
    - the earlier runners (`mutate63a.py` is the base; `mutate67c1.py`, `mutate67c2.py`, `mutate67d1.py` load it), the 21L tools, `artifacts/probe61c/`; `67b-ui.patch` and `67b2-draft/` (applied long ago: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 193):**
  - on CI: PR #229 green on the first run (7 checks pass; engines and media skipped, tests only; e2e 9m57s and 12m3s), merged;
  - locally: lint, typecheck; `pnpm test` 10,147 passed (385 files); `e2e/live-preview-scale.spec.ts` 4/4 (`--repeat-each=2`, en and ar, about 15 s each); mutation unit 9/9 and e2e 4/4 (control runs of 14–17 s passed).
  - Not run locally: the whole e2e (CI ran it green); no build (no app code changed: budgets as leg 192, main.js Tizen 442.4 KB).
- **Not verified:**
  - **On the TVs:** 67b, 67c1 and 67c2 on AVPlay and webOS's `<video>` plane (whether the hole shows the picture, whether `setDisplayRect` moves it without a flash on OK and Back: 67e). Also everything since step 61, 66c–66f and 66g's whole list.
  - **Real providers:**
    - a stream kept in the box after Back, or a resting preview, holds the provider's connection (67d2 ends it after hours);
    - **HLS sessions:** the mock counts only live `.ts` against `max_connections`. Real panels may count an HLS session for a while after its last segment, so a move from an HLS preview to another channel could be refused on a one-connection account (67e and real providers; the same applies to zapping since v1);
    - archive lag and refusals, paused live connections.
  - **Not e2e-reachable:** the gate's resume calling `previewChanged` (under disable-app the refusal's lift calls it too; the update gate never shows on the browser platform).
  - **Against the real services (step 34):** R2, Upstash, R2's CORS, a phone's upload.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **A one-connection provider in an e2e:** `mock({ fixture: { ...f, accounts: f.accounts.map(...maxConnections: 1) }, media: new PlaceholderMedia({ liveIntervalMs: 20 }) })` with `f = loadServerFixture()`. Only live `.ts` counts (HLS never). Fastify's `onResponse` doesn't fire for an aborted endless stream: time it with `reply.raw.once('close')` in `onRequest`.
- **Desktop Chromium holds a live `.ts` for about 250 ms** (it can't play TS), then the ladder goes to `.m3u8` and a placeholder stream fails soon after. A check that "an end stops the stream" needs a stream still opening (a mutant survived on an already-failed stream): sample the `<video>`'s `src` for 2 s after the end.
- **The list's first preview can start before `settled(root)`:** take a request log's count at the test's start.
- **Seeded walks:** use the LCG's high bits (`Math.floor(seed / 65536) % n`); its low bits cycle. The walk's oracle comes from its own record (the focus's segments, when each row was read).
- **500-row chunks:** a 300-key walk crosses few chunks; test "new data while resting" directly (`live.list.load(<another source's row>)` under `engine.hold`).
- **Python patch scripts:** a bash heredoc can mangle a `\'` in a search string; Write the script (or build the string with `chr(92)`).

**Leg 192, still true:**
- **`openSettings` (e2e/settings-rows.ts) presses UP once and expects the header:** call it from the list's row 0.
- **`html[data-preview]` is absent, not `off`, until a preview has run since the start.**
- **live-preview.spec has a stream request log** (`streams`), `videoSrc` and `storedOptions`; with previews off the column (`live-preview`) doesn't exist.
- **Settings › Player has 10 rows:** "Preview while browsing" is row 8, "Accessibility" row 9.
- **A fast e2e kill can be real:** always do the control run (memory mutation-script-windows). Never run mutation while a local e2e runs.
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless.

**Leg 191, still true:**
- **Ask an app callback that reads "what is on top" only after the screen pops.**
- **A Preact component that reads plain data repaints only when one of its signals changes:** `PreviewColumn` reads `live.version.value`.
- **The port 9 specs see a resting preview on slow CI runs:** `toRail` or a filter.
- **BACK keeps a live stream playing in the box** (with previews on): a spec that checks "stopped" after Back must go to the rail first.
- **Reading a CI failure:** `gh run download <run> --repo Omarmarei/Lablo --name playwright-report-N --dir <tmp>`, unzip the test's `trace.zip`, line up the `console` event's time with the `before` actions in `1-trace.trace`.
- **`playRow(index, programme, from, keep, stepped, taken)`:** `taken` plays nothing. `close(true)` is the BACK key's only.

**Leg 190, still true:**
- **A preview starts 600 ms after any rest on the live list, in every e2e** (with the setting on, the default). A spec that changes the provider under it: move the focus to the rail first.
- **The preview's state can satisfy the player's `data-container`/`data-plays` before the player's own request reaches the mock:** poll the request log.
- **With the default e2e mock (4 KB live TS), the synthetic live stream opens for about 44 s** before it fails. To fail fast, 404 a stream with a scenario (stream 104, row 5).
- **The live screen isn't painted while the player is open.**
- **The preview's `<video>`:** the box is 640×360 at x 1184 (96 in Arabic), y 134 (170 under the storage line).
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **Mutation via e2e:** never run another e2e, `pnpm test`, lint or typecheck while it runs; wait for its `DONE` line.

**Legs 185–189, still true:**
- **A test that names a constant the code doesn't export yet can hang vitest for good:** add stubs first. A hung vitest: `taskkill /PID <its pnpm pid> /T /F`.
- **A catalog refresh first shows the new list at the old focus index** until `findRow` moves the focus.
- **The player's shared `seq`:** anything that bumps it while the player is open drops the player's own pending row load or seek.
- **The controller's first play logs `stop` before `load`.** `await player.stop()` under `FakeClock` never settles: `void player.stop(); await clock.advance(100);`.
- **`FakeEngine.placing`** lists every `setRect`/`setFit`; `FakeEngine.open`/`maxOpen` count connections; **`FakeController`** logs `order`.
- **A refused archive is not `PRV-HTTP-404`** off Tizen's probe.
- **An e2e over `catchup-lag` picks its moment** (`live-lag.spec.ts`'s `goodMoment`).
- **A manual clock hides "the keys take time".**
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **A pause needs a picture:** paused states are tested in `player-media.spec.ts`.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists.**

**Older, still true:**
- **The mock's archives stop at now** (66a): for a programme on air use `mock({ now: () => NOW + 10 * MINUTE })`.
- **A check shows `pending | 0` while its job is `in_progress`.**
- **CI scope:** an `apps/tv/src/player` or `packages/player` source change runs engines (chrome68) and media (a test-only change didn't); an `e2e/` change runs every e2e job.
- **The Arabic catalog test refuses Latin letters**, and a plural in Arabic needs one in English too.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Fake timers beside a listening server:** `vi.getTimerCount()` counts the server's keep-alive timers.
- **Mutation:** a test that computes with a constant can't kill a changed constant; never wrap a mutation script in an outer `timeout`; web mutants caught only by an e2e need `build:web`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e runs.
- **A calibrated budget must sit below CI's 3× too.**
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; CSS `min()`/`max()`.
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Map`, Preact `effect`/`computed`, CSS `calc()`.
  - Write ES2019, with UI text from the catalogs.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs.
- **The full `pnpm test` can fail timing tests under load.** Rerun those files alone first.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow, row heights or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker).
- **Budgets now:**
  - Tizen main.js 442.4 of 500 KB (webOS 428.6);
  - settings.js 154.5 of 200;
  - ar.js 52.3 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–16 min (media is last). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public).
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
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g and 67e are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Leg 193's calls (reversible, none blocking):**
  - 67d split into 67d1 (tests at scale) and 67d2 (a preview left resting);
  - **a preview keeps the whole retry ladder** (opens are one at a time; a real dead stream fails fast on 404/403; a slow Samsung start needed the ladder in 39s7; OK's take-over keeps the stream). Look again with 67e's numbers;
  - **previews still report `play_result`** (no protocol change);
  - 67d2's proposal (above) is a proposal: 67d2's refine decides it.
- **Leg 192's calls:** "Preview while browsing" in Settings › Player (row 9 of 10), on by default; off = the full-width list with its next column, and Back stops the stream; the Chromium 68 walk not extended for the off layout; the port 9 specs keep `toRail` and their filters.
- **Leg 191's calls:** 67c split into 67c1 and 67c2; OK takes over only a still-on stream whose row request is unchanged; BACK alone keeps the stream, only for a live stream of a list row; adult never previews, even with "Lock adult groups" off; radio, adult and locked rows show a plain panel with no note.
- **Leg 190's and 67b's calls (reversible):** names cut before badges on every list row; the failure line checked on a 404 stream; specs that change the provider keep it off a resting preview; the gate's stop still ends a preview; the box is the controller's (`setPreview`); 640×360 at the list's inline end; the player plays the preview after 600 ms of rest; previews aren't in `plays` and aren't `tuned`; a failure is a line in the box; the hole is the box itself; the last channel's start goes first; no preview under the gate.
- **66f–66c's calls (reversible):** as in RELAY's rows 184–187.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none. Step 34's call.
- **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`): constants; Omar can change them.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers.

## Checks for Omar
1. **Press these keys for 67d1** (`pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it):
   - On the live list, hold DOWN for a few seconds: nothing plays in the box while the focus moves; let go, and after a moment the channel you stopped on plays.
   - Press CH− (PageDown) a dozen times quickly: the same, once the rows you land on have their names.
   - Press DOWN about twice a second for a few rows: nothing plays until you stop.
   - OK, then Back: the same channel goes on in the box; LEFT to the rail (RIGHT in Arabic): the box empties and nothing plays. `?locale=ar-SA`: the same, mirrored.
2. **Press these keys for 67c2:**
   - Settings › Player, DOWN to "Preview while browsing" (the ninth row): On. LEFT: Off.
   - Back twice to the list: the list fills the width, each row ends with "Next · …"; rest on a channel: no box, nothing plays.
   - OK: the channel plays full screen; Back: the list, the stream stopped.
   - Settings › Player › "Preview while browsing", OK: On. Back to the list: the box beside the list, and after a moment the channel plays in it (with `pnpm mock:media` run once).
   - Relaunch with it off: still off. `?locale=ar-SA`: the same, mirrored (RIGHT turns it off).
3. **Press these keys for 67c1** (`pnpm mock:media` once, then `pnpm mock` and `pnpm dev`):
   - Rest on "Lablo Test 1 SMPTE": the colour bars play in the box.
   - OK: full screen at once, the bars moving on with no black gap or restart.
   - Back: the list, the bars still moving in the box at once (no wait).
   - LEFT to the rail at once: the box empties.
   - DOWN to "Lablo Radio Test": no preview; the box stays a panel, with its name, now and next under it.
   - Settings › Parental control: unlock with your PIN, open the 18+ group: its channel doesn't preview; OK plays it.
   - `?locale=ar-SA`: the same, the box on the left (RIGHT to the rail).
4. **Press these keys for 67b2:** rest on "Lablo Test 1 SMPTE" (the box plays, the screen dark around it); DOWN quickly through a few rows (nothing plays until you stop); Settings › Player › Accessibility › Larger text (long names end in "…", the "Catch-up" badges stay whole). Without `pnpm mock:media` the box stays black, then after about 45 s says "This channel didn't play here. Press OK to open it."
5. **Press these keys for 66f.**
   - **Setup:** `pnpm mock:media` once, then `pnpm mock --scenario catchup-lag` and `pnpm dev`; Arabic with `?locale=ar-SA`.
   - **Keys:** `r` is RW, `f` is FF, `i` is INFO, Space is PLAY/PAUSE.
   - On "Lablo Test 1 SMPTE" live, in the first half of a minute: `i` (the bar hides), then LEFT. After a few seconds the picture plays from about 2–3 minutes back ("2 min behind live", "Go live"), with no error card.
   - Back to live (`f` or "Go live"), wait a few seconds, then `i` and LEFT again: it now asks about 3 minutes back at once (the lag it learned).
   - With a bigger lag (a copy of the scenario file with `lag_s: 240`, passed by path): LEFT goes back to live with "This part isn't in the channel's archive yet: back to live" for 5 s.
   - Space (paused), then switch to another app or tab and back: the bar still shows "Paused" on a black picture; Space plays the programme from the minute you paused.
   - Start over a programme that ends within a few minutes, then `f` towards its end: the next programme plays on, with no "The programme has ended" card.
6. **Press these keys for 66e:** on "Lablo Test 1 SMPTE" live, `r` shows the seek bar with "5 min behind live" and "Go live", and the picture jumps back; DOWN, then RIGHT six times (LEFT in Arabic) to "Go live", OK: live again; `i`, then LEFT: a minute back; `f`: live; on "Lablo Test FR - Mire" `r` does nothing; Picture → Stretch with Larger text: the row stays inside the bar.
7. **Press these keys for 66d:** OK on "Lablo Test 1 SMPTE"; Space: "Paused", "1 min behind live", "Go live"; Space again: plays from the paused minute; on "Lablo Test FR - Mire", Space twice: live again with "This channel has no catch-up: back to live".
8. **Press these keys for 66c:** "Start over" at the end of the programme's line (RIGHT six times; LEFT in Arabic); OK plays from the programme's start with "N min behind live" and "Go live"; the guide's cell on air of the first row opens "Watch live" / "Start over".
9. **66a (nothing on screen):** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now; a start one minute ago answers `404 Not in the archive yet`.
10. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files. Then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
11. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
12. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows a speed with "Fast enough for 4K".
13. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query is `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
14. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
15. **On the real TVs (step 66g, 67e and what's open since 61):** install today's main on the LG and the Samsung, then open live (rest on a channel: does the box show the picture, with no flash as it moves? OK and Back: does the picture move without a black flash? "Preview while browsing" off: the full-width list), the guide, Settings and the player once; press PLAY/PAUSE on a live channel twice, then RW, then "Go live"; leave a pause for 10+ minutes and resume; switch to Arabic. A leg does it when a TV answers by itself.
16. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
17. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
18. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
19. **Audio Guidance** on an LG that offers it (part of step 86).
20. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", 66e's "انتقل إلى البث المباشر", 66f's "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر", 67b2's "تعذّر تشغيل هذه القناة هنا. اضغط «موافق» لفتحها.", and 67c2's "المعاينة أثناء التصفح" / "تشغّل القناة المحددة في مربع بجانب القائمة".
21. **Release:** `pnpm release:check --no-build`.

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
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters; `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
