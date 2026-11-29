# Lablo IPTV: relay leg 192 opening prompt (written by leg 191, 2026-11-29)

You are leg 192 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–190** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a and 67b. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 330 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 191 (this one) refined step 67c and split it** into **67c1** (the logic) and **67c2** (the "Preview while browsing" setting and its layout). It **built 67c1** but **did not merge it**: the relay's context check came while CI was being fixed.
  - **What 67c1 does:**
    - **OK on a previewing channel takes its stream over.** The player's screen opens with no new play (counted in `plays`, `tuned`, PRE-CH kept) while the row's request is unchanged and the stream is still on. Otherwise it plays afresh.
    - **BACK on a live channel draws its stream back into the box.** No stop, no 600 ms wait. The BACK key only: STOP, the Guide key, the cards, "Still watching?" and the sleep timer stop it.
    - **Radio, adult and locked channels never preview** (an unlocked session's locked groups and channels; groups served adult, even with "Lock adult groups" off).
    - **Asked again:** the preview comes back when the gate or disable-playback lifts (`live.previewChanged()`), and after a refresh finds its channel (the player reopens it only for a changed request).
    - **The column under the box** now reads `live.version`, so a row that never previews still shows its now/next.
  - **PR #227** (`relay/iptv-20261101-214120` into `main`):
    - **pushed:** `0f5d2bc` (the feature) and `02111ed` (telemetry.spec's port 9 filter);
    - **committed, NOT pushed:** `ec707e7` (the five port 9 specs and RELAY's leg 191 row).
    - **CI run 1:** e2e 2/2 red (telemetry.spec ×2, `net::ERR_UNSAFE_PORT`).
    - **CI run 2:** e2e 1/2 red (backup.spec, the same refusal) and e2e 2/2 red (telemetry's day-7 test got one more send: the preview's failed `play_result`). Every other check was green both times: engines chrome68 about 10 min, media about 14–15 min, lint, unit, web, throttled.
    - **Cause:** a 67b race, not 67c logic. Those specs' playlists put streams on port 9 on purpose; on a slow CI run the focus rests 600 ms on the live list, so the preview asks for one.
    - **The fix (`ec707e7`, unpushed):** the backup specs drop the refusal line; telemetry.spec parks the focus on the rail after onboarding and after each reload to the live screen (`toRail`). 24/24 locally.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **No TV answered** (the LG timed out; the PC is on 192.168.1.x, not the Samsung's hotspot): **66g stays open.**
- **Next:** push `ec707e7` and merge PR #227 on green. Then tick 67c1, and only then start **67c2**.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 67c in full:** "Open from leg 190", "Refined in leg 191", **67c1** (with its "Built in leg 191" block) and **67c2**;
   - step 67d, 67e and 66g (`[needs TV]`);
   - the last progress rows (legs 190 and 191).
2. **docs/PLAN-2.md §6.6**; architecture.md "Built in step 67b2" and "Built in step 67c1".
3. **For 67c2** (grep; line numbers drift):
   - `apps/tv/src/settings/player-settings.ts`, `PlayerSettingsPage.tsx` (memory iptv-player-settings-rows: 9 rows ending in "Accessibility"; a new row goes before it; tests pin the counts);
   - `apps/tv/src/player/player-memory.ts` (options kept by name in `player.options`);
   - `apps/tv/src/live/LiveApp.tsx` (`PreviewColumn`, `ChannelRow`'s `narrow`), `live.css`;
   - `apps/tv/src/live/live-state.ts` (`mayPreview`, `previewChanged`);
   - `apps/tv/src/main.tsx` (`previewRow`, `keep`, `closed`).
4. **Memory:** iptv-ui-test-gotchas (leg 191's lines), iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-player-settings-rows, iptv-text-fit-check, iptv-css-pipeline-gotchas, iptv-tv-bundle-polyfills, mutation-script-windows, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows `ec707e7`, `02111ed`, `0f5d2bc`, `10aa7f2`.
   - `origin/relay/iptv-20261101-214120` is `02111ed` (one commit behind), and origin/main is `bd8334d`.
   - `gh pr view 227 --repo Omarmarei/Lablo --json state` says OPEN.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, and run 66g's list (and, if time allows, 67e's box checks and 67c1's OK/Back on AVPlay). Otherwise go on.
3. **Finish 67c1 (merge PR #227):**
   - a secrets scan of `02111ed..HEAD`;
   - make the repo public, wait about 30 s, `git -C "<wt>" push origin relay/iptv-20261101-214120`;
   - wait about 20 s, check the checks show as pending, then start one background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge 227 --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/227/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`) and the trace (`gh run download <run> --name playwright-report-N`). If it's another spec resting on an unplayable stream (an `ERR_UNSAFE_PORT` or an extra `play_result`), fix it the same way. A known flake (memory iptv-ci-media-ffmpeg-apt): `gh run rerun <run> --failed` while public;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`. Tick 67c1 in RELAY ("**Done in legs 191–192** (PR #227 as `<merge>`)"), fill leg 191's row's commit column with the merge, add leg 192's row, commit.
   - **The 3 riskiest changes going in** (standing merge rule):
     1. BACK now leaves a live stream playing in the box (on the provider's connection) until the focus leaves the list;
     2. OK reuses the preview's stream, so the player's screen can open mid-ladder (`opening`, `reconnecting`) with the stream's own status;
     3. the never-preview rule matches groups by the item's `group` and source, as the query worker's `itemLocked` does.
4. **Step 67c2: the setting "Preview while browsing",** on by default. Refine first and write what changes into the step. Leg 191's plan:
   - **The row:** a Settings › Player row before "Accessibility", kept in `player.options` as `preview: 'off'` (absent when on). Update the row-count pins (memory iptv-player-settings-rows) and add en/ar strings (no Latin letters in Arabic).
   - **Off means no column:** the list goes back to its full width with its next column, i.e. `ChannelRow` without `narrow` and no `PreviewColumn`. That is the layout before 67b2; its CSS should still exist (check).
   - **Off means no preview:** give live-state an option such as `previewAllowed: () => boolean` read in `mayPreview` (no waits at all), and main's `keep` follows it too.
   - **A change applies at once:** call `live.previewChanged()`.
   - **Tests:**
     - unit tests (player-memory, settings rows, live-state with it off);
     - e2e en/ar (turn it off: no column, rows with next, no preview after a rest; on again: the column and a preview);
     - the text-fit walk of both layouts at both sizes (en, ar, en-XA);
     - `pnpm verify:engines --self-test --engine chrome68` if any row or list CSS changes.
   - **Optional:** the port 9 specs could turn previews off through the profile instead of `toRail`/filters (cleaner and deterministic).
   - Standard done: tests first, mutation with the list written first, a press-these-keys list. If it outgrows the leg, split again.
5. **CI and merge** for 67c2 as in step 3.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: `ec707e7` on `02111ed` on `0f5d2bc` on `10aa7f2` (leg 190's handover) on `d7a4077` on `bd8334d` (origin/main).
  - The remote branch is at `02111ed`. **This handover's own commit sits on top of `ec707e7`, also unpushed.**
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 191 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first);
  - `dist/`: **leg 191's build of 67c1** (`0f5d2bc` plus the column fix; no app change after it);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate67c1.py`, `mutate67c1-list.md` (with results), `mutate67c1-unit.log`, `mutate67c1-e2e.log`;
    - leg 191's logs: `e2e67c1-*.log` (`e2e67c1-chromium.log`, `-throttled.log` and `-media-all.log` are the full runs), `test67c1.log`, `lint67c1*.log`, `typecheck67c1*.log`, `build67c1.log`;
    - the earlier runners (`mutate63a.py` is the base), the 21L tools, `artifacts/probe61c/`; `67b-ui.patch` and `67b2-draft/` (applied long ago: delete whenever).
- **CI's downloaded report** (run 1's e2e 2/2) is in the job's tmp folder; not needed.
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 191, locally):**
  - lint and typecheck;
  - `pnpm test` 10,126 passed (385 files);
  - the whole e2e: chromium 281 passed, plus the 3 specs this step changed (live.spec ×2, player.spec), fixed and rerun green; throttled 9; media 29, plus player-media's reconnect test, fixed and rerun green;
  - the port 9 specs 24/24 after `ec707e7`;
  - mutation 50/50 (first pass 47/50);
  - `build:tv` within every budget.
- **On CI (PR #227):** all checks but e2e green twice. The e2e fix isn't pushed yet.
- **Not verified:**
  - **On the TVs:** 67b and 67c1 on AVPlay and webOS's `<video>` plane (whether the hole shows the picture, whether `setDisplayRect` moves it without a flash on OK and Back: 67e). Also everything since step 61, 66c–66f and 66g's whole list.
  - **Real providers:**
    - a stream kept in the box after Back holds the provider's connection;
    - how a provider's connection limit takes a preview's quick open and close (67d);
    - archive lag and refusals, paused live connections.
  - **Not e2e-reachable:** the gate's resume calling `previewChanged` (under disable-app the refusal's lift calls it too; the update gate never shows on the browser platform).
  - **Against the real services (step 34):** R2, Upstash, R2's CORS, a phone's upload.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **Ask an app callback that reads "what is on top" only after the screen pops.** `keep` was first asked before `nav.pop()`, so main's `live.nav.top === live.home` always said no. The unit tests' fake `keep` didn't notice; they now record `nav.top.id` (`tops`).
- **A Preact component that reads plain data (`live.guide`, a Map) repaints only when one of its signals changes:** `PreviewColumn` reads `live.version.value` now.
- **The port 9 specs see a resting preview on slow CI runs** (telemetry, backup, backup-code, backup-settings, backup-logins-xa): Chromium logs `net::ERR_UNSAFE_PORT`, and the failed play is a `play_result`. Locally they rarely rest 600 ms; CI does. Use `toRail` or a filter; a new spec on unplayable streams needs the same.
- **BACK keeps a live stream playing in the box:** a spec that checks "stopped" after Back must go to the rail first.
- **Testing a re-ask when a rule lifts:** wait out the list's 600 ms under the rule first (check nothing previews), else the re-ask is never exercised.
- **Reading a CI failure:** `gh run download <run> --repo Omarmarei/Lablo --name playwright-report-N --dir <tmp>`, unzip the test's `trace.zip`, and line up the `console` event's time with the `before` actions in `1-trace.trace` (python, `json.loads` per line).
- **Guards behind guards:** four `keptRow` checks were redundant (a hold is paused or a catch-up; a refusal stops the stream; a rewind is a catch-up on the bar) and left the code; so did an end call in `previewChanged`.
- **A bash-heredoc python script that writes Python source turns `'\\n'` into a real newline:** use `chr(10)` or Edit the line.
- **`playRow(index, programme, from, keep, stepped, taken)`:** `taken` plays nothing (the preview's stream). `close(true)` is the BACK key's only.

**Leg 190, still true:**
- **A preview starts 600 ms after any rest on the live list, in every e2e.** A spec that changes the provider under it logs the preview's retries (404/403): move the focus to the rail first, and come back before OK.
- **The preview's state can satisfy the player's `data-container`/`data-plays` before the player's own request reaches the mock:** poll the request log (`expect.poll`).
- **The mock's synthetic live stream opens for about 44 s** before it fails. To fail fast, 404 a stream with a scenario (stream 104, row 5).
- **The live screen isn't painted while the player is open:** the column (`live-preview`) doesn't exist then.
- **`misfits` stops at the first painted box:** `boxCut` checks a badge cut by its row. When adding a painted chip or badge, check the text-fit walk sees it cut (a control run on the old CSS).
- **The preview's `<video>`:** the box is 640×360 at x 1184 (96 in Arabic), y 134 (170 under the storage line).
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **Mutation via e2e:** the runner edits app sources served live by vite. Never run another e2e, `pnpm test`, lint or typecheck while it runs; wait for its `DONE` line.
- **Heredocs in Bash break on quotes:** Write a Python patch script (`newline=""`, `python -X utf8`, assert each old text occurs once).
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless, but use `--dir`/`-C` and absolute paths.

**Leg 189, still true:**
- **A test that names a constant the code doesn't export yet can hang vitest for good** (`advance(NaN)` loops on the minute tick): add stubs first. A hung vitest: find its own tree by command line, then `taskkill /PID <its pnpm pid> /T /F`.
- **A catalog refresh first shows the new list at the old focus index** until `findRow` moves the focus (`relocating`).
- **The player's shared `seq`:** anything that bumps it while the player is open drops the player's own pending row load or seek.

**Leg 188, still true:**
- **The controller's first play logs `stop` before `load`.**
- **`await player.stop()` under `FakeClock` never settles:** write `void player.stop(); await clock.advance(100);`.
- **`FakeEngine.placing`** lists every `setRect`/`setFit` call.
- **A rounding mutant needs a case where it differs.**

**Leg 187, still true:**
- **A refused archive is not `PRV-HTTP-404`** off Tizen's probe: tests use a `provider` failure with no `playing` in that play.
- **An e2e over `catchup-lag` picks its moment** (`live-lag.spec.ts`'s `goodMoment`) and filters its 404 console line.
- **In a non-media e2e the synthetic live stream never plays.** In a media e2e the bar hides once the picture plays: DOWN-poll to `player/actions/0`.
- **`later(fn)`** is the one 0 ms slot after a status.

**Leg 186 and 185, still true:**
- **A manual clock hides "the keys take time":** advance the test clock between keys for anything compared with `wall()`.
- **Non-media e2e:** `remote.press('INFO')` and `data-info="false"` give "the bar hidden".
- **`misfits` measures a box's border, not its padding, and flex shrinks rather than overflowing.**
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO (`e2e/remote-keys.ts`).
- **A pause needs a picture:** paused states are tested in `player-media.spec.ts` (`expectFits`).
- **Native HLS on the desktop may not send `ended` at an archive's end:** diagnose from `trace.zip`.
- **An existing test can pin "a key does nothing":** grep the tests for an intent first.
- **The info bar's row of six** has 20 px left in English with Larger text and "Picture: Stretch".
- **`LiveApp.tsx` paints the guide only for the screen ids it lists.**

**Older, still true:**
- **The mock's archives stop at now** (66a): for a programme on air use `mock({ now: () => NOW + 10 * MINUTE })`.
- **`FakeController`:** `set` tells listeners on every call; `stop()` sets `idle` and counts `stops`; it logs `order` (box, play, stop, the page's `player`/`preview` on/off).
- **A check shows `pending | 0` while its job is `in_progress`.**
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines (chrome68) and media; an `e2e/` change runs every e2e job.
- **The Arabic catalog test refuses Latin letters**, and a plural in Arabic needs one in English too.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Don't read a page's line order right after it opens:** wait for a positive match.
- **Fake timers beside a listening server:** `vi.getTimerCount()` counts the server's keep-alive timers.
- **Mutation:** a test that computes with a constant can't kill a changed constant; a fast e2e kill needs an unmutated control run; never wrap a mutation script in an outer `timeout`; web mutants caught only by an e2e need `build:web` in their command.
- **`next.config.ts` can import a relative TS module**; `headers()` lands in `.next/routes-manifest.json` at build.
- **A route module's module-level state persists across tests in one file:** `vi.resetModules()`, then `await import(route)`.
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date.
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
- **TS 5.7+ `Uint8Array<ArrayBufferLike>` isn't a `BodyInit`:** cast `as Uint8Array<ArrayBuffer>`.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank (67e's box shots will need that in mind).
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect`, `pnpm mock` and `next start` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow, row heights or the list's width,** run `pnpm verify:engines --self-test --engine chrome68` before CI (about 10 min; needs `pnpm build:tv` and Docker).
- **Budgets now:**
  - Tizen main.js 441.9 of 500 KB (webOS 428.1);
  - settings.js 154.2 of 200;
  - ar.js 52.2 of 200;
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
- **Leg 191's calls (all reversible, none blocking):**
  - 67c split into 67c1 (logic) and 67c2 (the setting); **67c2's "off" is no column** (the list back to full width with its next column), not an empty panel;
  - OK takes over only a still-on stream whose row request is unchanged (a failed preview, OK inside the wait, or a changed request plays afresh);
  - BACK alone keeps the stream (STOP, the Guide key, cards, "Still watching?", the sleep timer stop it), and only for a live stream of a list row (no catch-up, movie or pinned channel);
  - **adult never previews, even with "Lock adult groups" off** (a preview starts by itself); radio, adult and locked rows show a plain panel with no note;
  - **open:** previews still report `play_result` (leg 188's call). This leg saw it add an event per preview in telemetry; whether a preview's play should carry a flag, or not be reported, is a protocol question for later.
- **Leg 190's and 67b's calls (reversible):** names cut before badges on every list row; the failure line checked on a 404 stream; specs that change the provider keep it off a resting preview; the gate's stop still ends a preview; the box is the controller's (`setPreview`); 640×360 at the list's inline end; the player plays the preview after 600 ms of rest; previews aren't in `plays` and aren't `tuned`; a failure is a line in the box; the hole is the box itself; the last channel's start goes first; no preview under the gate.
- **Open for 67d:** a preview left resting for hours (or a stream kept after Back) holds the provider's connection and keeps the screensaver away ("Still watching?" counts only the player); whether a preview runs the whole ladder (about 44 s of retries).
- **66f–66c's calls (reversible):** as in RELAY's rows 184–187 (refusals, newest minutes, the lag per source, the kept hold, the run-on, LEFT rewinds only with the bar hidden, "Go live" at the seek bar's end, the screensaver during a live pause, "Start over" at the end of the programme's line).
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
1. **Press these keys for 67c1** (after PR #227 merges): `pnpm mock:media` once, then `pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it.
   - Rest on "Lablo Test 1 SMPTE": the colour bars play in the box.
   - OK: full screen at once, the bars moving on with no black gap or restart.
   - Back: the list, the bars still moving in the box at once (no wait).
   - LEFT to the rail at once: the box empties.
   - DOWN to "Lablo Radio Test": no preview; the box stays a panel, with its name, now and next under it.
   - Settings › Parental control: unlock with your PIN, open the 18+ group: its channel doesn't preview; OK plays it.
   - `?locale=ar-SA`: the same, the box on the left (RIGHT to the rail).
2. **Press these keys for 67b2:** rest on "Lablo Test 1 SMPTE" (the box plays, the screen dark around it); DOWN quickly through a few rows (nothing plays until you stop); Settings › Player › Accessibility › Larger text (long names end in "…", the "Catch-up" badges stay whole). Without `pnpm mock:media` the box stays black, then after about 45 s says "This channel didn't play here. Press OK to open it."
3. **Press these keys for 66f.**
   - **Setup:** `pnpm mock:media` once, then `pnpm mock --scenario catchup-lag` and `pnpm dev`; Arabic with `?locale=ar-SA`.
   - **Keys:** `r` is RW, `f` is FF, `i` is INFO, Space is PLAY/PAUSE.
   - On "Lablo Test 1 SMPTE" live, in the first half of a minute: `i` (the bar hides), then LEFT. After a few seconds the picture plays from about 2–3 minutes back ("2 min behind live", "Go live"), with no error card.
   - Back to live (`f` or "Go live"), wait a few seconds, then `i` and LEFT again: it now asks about 3 minutes back at once (the lag it learned).
   - With a bigger lag (a copy of the scenario file with `lag_s: 240`, passed by path): LEFT goes back to live with "This part isn't in the channel's archive yet: back to live" for 5 s.
   - Space (paused), then switch to another app or tab and back: the bar still shows "Paused" on a black picture; Space plays the programme from the minute you paused.
   - Start over a programme that ends within a few minutes, then `f` towards its end: the next programme plays on, with no "The programme has ended" card.
4. **Press these keys for 66e:** on "Lablo Test 1 SMPTE" live, `r` shows the seek bar with "5 min behind live" and "Go live", and the picture jumps back; DOWN, then RIGHT six times (LEFT in Arabic) to "Go live", OK: live again; `i`, then LEFT: a minute back; `f`: live; on "Lablo Test FR - Mire" `r` does nothing; Picture → Stretch with Larger text: the row stays inside the bar.
5. **Press these keys for 66d:** OK on "Lablo Test 1 SMPTE"; Space: "Paused", "1 min behind live", "Go live"; Space again: plays from the paused minute; on "Lablo Test FR - Mire", Space twice: live again with "This channel has no catch-up: back to live".
6. **Press these keys for 66c:** "Start over" at the end of the programme's line (RIGHT six times; LEFT in Arabic); OK plays from the programme's start with "N min behind live" and "Go live"; the guide's cell on air of the first row opens "Watch live" / "Start over".
7. **66a (nothing on screen):** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today, YYYY-MM-DD>:<the last hour, UTC, HH>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now; a start one minute ago answers `404 Not in the archive yet`.
8. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files. Then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
9. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
10. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally"), opened with `?api=<its origin>`: Settings › Check the connection shows a speed with "Fast enough for 4K".
11. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query is `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
12. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
13. **On the real TVs (step 66g, 67e and what's open since 61):** install today's main on the LG and the Samsung, then open live (rest on a channel: does the box show the picture, with no flash as it moves? OK and Back: does the picture move without a black flash?), the guide, Settings and the player once; press PLAY/PAUSE on a live channel twice, then RW, then "Go live"; leave a pause for 10+ minutes and resume; switch to Arabic. A leg does it when a TV answers by itself.
14. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
15. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
16. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
17. **Audio Guidance** on an LG that offers it (part of step 86).
18. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", 66e's "انتقل إلى البث المباشر", 66f's "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر", and 67b2's "تعذّر تشغيل هذه القناة هنا. اضغط «موافق» لفتحها."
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
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters; `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
