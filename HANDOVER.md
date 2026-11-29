# Lablo IPTV: relay leg 198 opening prompt (written by leg 197, 2026-11-29)

You are leg 198 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–196** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a and 68b1. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 380 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 197 (this one) refined and built 68b2, Settings › "Reminders"** (PLAN-2 §6.7). **68b2 and 68b are ticked.**
  - **Refined** (RELAY's block "Refined in leg 197" under 68b2):
    - a Settings row after "Channels", in **settings.js** (`APP_LAZY` already owns `apps/tv/src/settings/`: no new lazy file);
    - not the guide (one zone, no header row), not the live header (full), not Home (68e's shelf goes there).
  - **Built** (block "Built in leg 197"; architecture.md "Built in step 68b2"):
    - `apps/tv/src/settings/reminders-page.ts`: the rows are main's reminder store's `list`, less the ended ones, by start then key. A removal, or an alert answered while the page is open, shows at once. The channels' names come from one `itemsByKey` per opening, and again for a key that comes in later. A channel the worker doesn't give (gone, or locked now) is left out.
    - **OK on a row:** a dialog with "Remove reminder" (focused) and "Cancel". Remove goes through the store, so the clock and the details follow.
    - `RemindersPage.tsx`: it reuses the channels' row classes (`groups__*`), so no CSS changed.
    - The row `reminders` (`settings-items.ts`), the `reminders` option in `settings-state.ts` (main passes its store), and `SettingsScreen.tsx`.
    - en/ar words `settings.reminders`, `settings.remindersHint`, `reminders.*`. The Arabic line is "… من {start} إلى {end}".
  - **PR #233, merged as `df8e25f`** (green on the first run). Mutation 54/54.
  - **Sizes:** settings.js 154.5 → 159.1 KB; main.js Tizen 449.1 → 449.6.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **No TV answered** (the LG timed out; the PC is on 192.168.1.x, not the Samsung's hotspot): **66g and 67e stay open** (`[needs TV]`).
- **Next: step 68c, the guide scan** (phase 14, PLAN-2 §6.7):
  - `scanGuide(terms)` in core, run by the extras worker in chunks, over every guide's current generation;
  - cached per text and generation;
  - **Done when:** standard done; the bench at scale is in the row.
  - **Check first what already exists:** step 62b built `packages/data/src/guide-scan.ts` and the extras worker (`__LABLO_TEST__.scanGuides('news')`). Refine 68c against it (what's there, what 68c adds: core's `scanGuide`, the AND words from `search.ts`, the cache per text and generation, chunks), write the block "Refined in leg 198", then build.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 68** in full: "Refined in leg 195", 68b1's and 68b2's blocks (briefly), and **68c–68g**;
   - 67e (`[needs TV]`), 66g (`[needs TV]`);
   - the last progress rows (legs 196 and 197).
2. **docs/PLAN-2.md §6.7** (Reminders and Follow my team): "Risks: scan time over about 670k programmes on the Samsung. Benchmark first."
3. **docs/architecture.md:** "Built in step 62b: the extras worker" (`extras.worker.ts`, `extras-service.ts`, `guide-scan.ts`), "Built in step 68b2", "Built in step 68b1".
4. **For 68c** (grep; line numbers drift):
   - `packages/data/src/guide-scan.ts`, `extras-service.ts`, `extras.worker.ts` (62b's scan: what it reads, its chunks, its answer);
   - `packages/core/src/epg-guide.ts` (the bucket columns, `EPG_WINDOWS`: 68f's "low-memory TVs scan fewer days" is this window);
   - `packages/core/src/search.ts` (`normalizeName`, AND words). **Never import search.ts into main** (+5 KB of typed-array polyfills): the scan runs in the extras worker (budget 150 KB, 32.7 used);
   - `tools/bench/` (`pnpm bench`) and memory iptv-bench-measurement (bound memory with child runs; local timings ±30%);
   - the guide generations (how a guide swap names its generation; the scheduler's `guidesChanged`).
5. **Memory:** iptv-bench-measurement, iptv-v8-substring-retention, iptv-tv-bundle-polyfills, iptv-data-layer-test-gotchas, iptv-parser-test-patterns, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, mutation-script-windows, iptv-ui-test-gotchas (leg 197), iptv-tv-autonomous-muted, iptv-relay-overlap-ci, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `25cd81b` (RELAY tick 68b2, leg 197's row), `df8e25f` (PR #233's merge), `51549dc` (68b2).
   - `origin/main` is `df8e25f`; `origin/relay/iptv-20261101-214120` is `51549dc` (the two docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g/67e, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, run 66g's list, then 67e's box checks, 67c1's OK/Back on AVPlay and webOS's `<video>` plane, 67c2's off switch, 67d2's rest (the sleep timer at 30 minutes is the quickest), and 68b1's alert over AVPlay and the LG's `<video>` (68g's second half). Otherwise go on.
3. **Step 68c.**
   - Refine first (against 62b's `guide-scan.ts`), and write the block into RELAY.
   - Then tests first (fixture oracles, fast-check where the matching splits; memory iptv-parser-test-patterns); the bench at scale (about 670k programmes) with its numbers in the row; mutation with the list written first.
   - It has no new UI unless the refine finds one, so no text-fit or keys list unless it does.
   - The worker budget: extras 32.7 of 150 KB.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `df8e25f..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`; wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep `✘`) and the trace (`gh run download <run> --name playwright-report-N`). A known flake (memory iptv-ci-media-ffmpeg-apt): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick the step, add the leg's row, commit.
   - **The 3 riskiest changes** go in the final report (standing merge rule).
5. **After 68c:** 68d (My teams), 68e (Remind me of all, maybe with 68f), 68g `[needs TV]`.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `25cd81b` (RELAY tick 68b2, leg 197's row), on `df8e25f` (PR #233's merge), on `51549dc` (68b2), on `799fc0c` (leg 196's handover).
  - The remote branch is at `51549dc`; `origin/main` is at `df8e25f`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 197 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 197's build of 68b2 (before the last one-line guard removal, so sizes are the same);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate68b2.py`, `mutate68b2-list.md` (with the run's notes), `mutate68b2-unit.log`, `mutate68b2-e2e.log`;
    - leg 197's logs: `e2e68b2-*.log`, `test68b2.log`, `lint68b2.log`, `typecheck68b2*.log`, `build68b2.log`;
    - screenshots: `artifacts/screenshots/reminders-{page,menu,none}-{en,ar}.png`, `artifacts/screenshots/text-fit/*-settings-reminders*.png`;
    - the earlier runners (`mutate63a.py` is the base; `mutate67c1.py`…`mutate68b2.py` load it), `poly-probe.py` (outdated: memory iptv-tv-bundle-polyfills, leg 196), the 21L tools, `artifacts/probe61c/`; `67b-ui.patch` and `67b2-draft/` (applied long ago: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 197):**
  - on CI: PR #233's first run green (8 checks, media skipped since no player change: engines chrome68 9m50s, e2e 10m5s and 11m34s, throttled 2m14s, unit 2m50s, web 3m5s), merged;
  - locally:
    - lint, typecheck (the app and the root project);
    - `pnpm test`: 10,338 passed (391 files);
    - e2e: text-fit (4), reminders-page (en, ar), reminders, settings-loading, parental-settings (14 passed);
    - mutation: 54/54;
    - `build:tv`: main.js Tizen 449.6 KB, webOS 435.9, settings.js 159.1, ar.js 54.1, the workers unchanged (query 110.4, extras 32.7).
- **Not verified:**
  - **Reminders on the TVs:** an alert over AVPlay and over the LG's `<video>` plane; Watch from an alert on a TV (68g). The Reminders page on a TV (the LG's Magic Remote pointer on its rows).
  - **Whether a TV keeps timers while Lablo is hidden:** the clock re-arms on visible, so a minute missed while hidden alerts at once ("On now"), but a TV that suspends without a `visible` event would miss it.
  - **On the TVs:** 67b, 67c1, 67c2 and 67d2 on AVPlay and webOS's `<video>` plane (67e). Also everything since step 61, 66c–66f and 66g's whole list.
  - **Whether the TV's own screensaver comes** once a rested preview stops.
  - **Real providers:** HLS sessions counted against `max_connections` after their last segment; archive lag and refusals; paused live connections.
  - **Pointer users (LG Magic Remote):** pointer moves and the wheel don't count as keys for "Still watching?" or a preview's rest; a click is untested on a TV.
  - **Against the real services (step 34):** R2, Upstash, R2's CORS, a phone's upload.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **An empty list zone's focus path is `<screen>/<zone>/-1`** (`reminders/rows/-1`). OK on an empty zone never reaches `onSelect`, so a "row undefined" guard behind it is redundant (its mutant survived; the guard went).
- **The Arabic catalog test needs an Arabic letter in every Arabic string**, not only no Latin letters. A placeholder-only line (`'{a} · {b} · {c}'`) fails: give the Arabic words (`من {start} إلى {end}`) with the same arguments as English.
- **Two SettingsScreen view tests build a fake `Settings`** (`channel-edit-screen.test.ts`, `unmatched-screen.test.ts`): a new nullable page whose `pending` joins `data-pending` needs `<page>: null` in both fakes.
- **Settings' intro line (`guides__intro`) is one line:** with Larger text, English of about 97 characters fit and 104 were cut by 12 px.
- **Making a reminder inside text-fit's Settings loop:** `settled(guide-screen)` before the first key in the guide.
- **A page that reuses the channels' row classes changes no CSS:** no `verify:engines` run needed.
- **`signal.subscribe(fn)` runs `fn` untracked** (signals-core 1.14.5): safe for a callback that writes other signals; an `effect` reading `pending.value += 1` would subscribe to it.
- **Python patch scripts:** a `\n` inside a pattern of a `.py` file (a mutation runner) is two characters in the file: edit such files with the Edit tool, not a heredoc'd Python replace.

**Leg 196, still true:**
- **Never import `keySource` (or anything from core's `search.ts`) into main:** +5 KB minified of typed-array polyfills.
- **Measuring main's modules:** leg 29's `artifacts/poly-probe.py` is outdated; leg 196's method is in memory iptv-tv-bundle-polyfills.
- **The wide dialog's buttons wrap** (`flex-wrap: wrap`, about 1,104 px for the row): pick short labels for a toggle that changes width.
- **`page.clock.install()` before onboarding survives `page.reload()`:** after a reload the last channel watched resumes in the player.
- **A redundant guard can't die in mutation:** check before the run whether another covers it, and remove it.
- **text-fit's last step** (the resumed player's Back, then `page.clock`) failed once under 2 workers locally; it passed alone and on CI.

**Leg 195, still true:**
- **A new optional profile field touches five places:** its module; `profile.ts` (type, `ProfileEdit` kind, delete-when-empty); `source-removal.ts`; `index.ts` and `client.ts`; `check-backup`'s `KEPT_MARKERS`.
- **`pnpm e2e:web --project=tv e2e/backup-api.spec.ts --workers=1`** with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef` runs locally in about 25 s.
- **Programme details exist only in the guide.** Search lists no programmes; 68d's matches will open the same dialog.
- **`DetailsTarget`'s times are the grid's** (UTC minutes after the tvg-shift).

**Leg 194, still true:**
- **A clock jump of 4+ hours with no key ends the live list's preview** (67d2): see `live-preview-rested` (`data-reason="idle"`), then INFO brings it back. Grep `e2e/` for long jumps before CI.
- **`page.clock.install()` works mid-test** when a `page.goto` follows: keep such a step last.
- **The sleep timer row** is Settings › Player's row 6 (`player-settings-sleep`).
- **One background CI watcher only.**

**Leg 193, still true:**
- **A one-connection provider in an e2e:** `mock({ fixture: { ...f, accounts: f.accounts.map(...maxConnections: 1) }, media: new PlaceholderMedia({ liveIntervalMs: 20 }) })` with `f = loadServerFixture()`. Only live `.ts` counts.
- **The list's first preview can start before `settled(root)`:** take a request log's count at the test's start.
- **Seeded walks:** use the LCG's high bits.

**Leg 192, still true:**
- **`openSettings` (e2e/settings-rows.ts) presses UP once and expects the header:** call it from the list's row 0.
- **`html[data-preview]` is absent, not `off`, until a preview has run since the start.**
- **Settings has 14 rows since 68b2** ("Reminders" is row 4). **Settings › Player has 10 rows:** "Still watching?" row 5, the sleep timer row 6, "Preview while browsing" row 8, "Accessibility" row 9.
- **A fast e2e kill can be real:** always do the control run. Never run mutation while a local e2e runs.

**Leg 191, still true:**
- **Ask an app callback that reads "what is on top" only after the screen pops.**
- **A Preact component that reads plain data repaints only when one of its signals changes.**
- **The port 9 specs see a resting preview on slow CI runs:** `toRail` or a filter.
- **BACK keeps a live stream playing in the box** (with previews on).
- **Reading a CI failure:** `gh run download <run> --repo Omarmarei/Lablo --name playwright-report-N --dir <tmp>`, unzip the test's `trace.zip`.

**Leg 190 and older, still true:**
- **A preview starts 600 ms after any rest on the live list, in every e2e.** A spec that changes the provider under it: move the focus to the rail first.
- **With the default e2e mock (4 KB live TS), the synthetic live stream opens for about 44 s** before it fails. To fail fast, 404 a stream with a scenario.
- **`--project=throttled` runs the whole chromium project first:** add `--no-deps`.
- **Mutation via e2e:** never run another e2e, `pnpm test`, lint or typecheck while it runs; wait for its `DONE` line.
- **A test that names a constant the code doesn't export yet can hang vitest for good:** add stubs first. A hung vitest: `taskkill /PID <its pnpm pid> /T /F`.
- **The player's shared `seq`:** anything that bumps it while the player is open drops the player's own pending row load or seek.
- **The controller's first play logs `stop` before `load`.** `await player.stop()` under `FakeClock` never settles.
- **The desktop's keys:** Space PLAY/PAUSE, `r` RW, `f` FF, `i` INFO; PageUp/PageDown are CH+/CH−.
- **`LiveApp.tsx` paints the guide only for the screen ids it lists.**
- **The mock's archives stop at now** (66a): for a programme on air use `mock({ now: () => NOW + 10 * MINUTE })`.
- **A check shows `pending | 0` while its job is `in_progress`.**
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` change runs all 9 (68c will).
- **The Arabic catalog test refuses Latin letters** (and needs an Arabic one), and a plural in Arabic needs one in English too.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits.
- **Mutation:** a test that computes with a constant can't kill a changed constant; never wrap a mutation script in an outer `timeout`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** Never build while an e2e or a mutation run is going.
- **A calibrated budget must sit below CI's 3× too.**
- **`gh pr merge` can get a GraphQL 500 and not merge:** use `gh api -X PUT …/pulls/N/merge -f merge_method=merge`.
- **A new worker entry needs:** the package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts`.
- **`page.evaluate` awaits a returned promise:** store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`** (the alert host has its own root: use `e2e/alerts.ts`).
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), core's `search.ts` (+5 KB), `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; CSS `min()`/`max()`.
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`/`keys`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Map`, `Set`, Preact `effect`/`computed`/`subscribe`, CSS `calc()`, `Number.isSafeInteger`.
  - Write ES2019, with UI text from the catalogs.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **e2e on the dev server serves `apps/tv/src` live.** Never edit or mutate app sources while e2e runs (test files are safe).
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
  - Tizen main.js 449.6 of 500 KB (webOS 435.9);
  - settings.js 159.1 of 200;
  - ar.js 54.1 of 200;
  - workers: query 110.4, pair 107.0, backup 103.7, config 102.3, ingest 101.8, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–16 min (media is last; it skips without a player change). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first.
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.
- **A `cd "<wt>" && …` moves the session's primary directory to the worktree.** Harmless.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only, never a key value.
- **No team, league or broadcaster names** in the app, the tests or the store copy (68f's rule, PLAN-2 §6.7): use neutral programme titles and scan terms in tests (68c's fixtures too).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g and 67e are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Leg 197's calls (reversible, none blocking):**
  - the Reminders page is a Settings row after "Channels", in settings.js;
  - a reminder whose channel the worker doesn't give (gone, or locked now) is left out of the page, not shown as "not found";
  - the dialog's "Remove reminder" is focused (a removed one is easy to set again in the guide);
  - no "Remove all" (68e's automatic adds may want it), no Watch from the page.
- **Leg 196's calls:** the toggle reads "Remind me" / "Reminder set"; a reminder whose channel is gone or locked at alert time gives no alert and goes; Watch closes the player first unless it plays that channel live; `closed` keeps the reminder, Watch / Dismiss / timeout take it out; `located` has no source list.
- **Leg 195's calls:** a reminder keeps `end`; the channel by its key, no re-matching; the 100 cap refuses; an edit that changes nothing writes nothing; 68f may join 68e's leg.
- **Leg 194's calls:** the preview's rest count lives in the player's guard; the sleep timer's end also ends a preview; no prompt over the list; any key brings it back.
- **Leg 193's calls:** 67d split into 67d1 and 67d2; a preview keeps the whole retry ladder; previews still report `play_result`.
- **Leg 192's calls:** "Preview while browsing" in Settings › Player, on by default; off = the full-width list with its next column.
- **Leg 191's calls:** OK takes over only a still-on stream whose row request is unchanged; BACK alone keeps the stream; adult never previews.
- **Leg 190's and 67b's calls (reversible):** names cut before badges; the gate's stop ends a preview; 640×360 at the list's inline end; 600 ms of rest.
- **66f–66c's calls (reversible):** as in RELAY's rows 184–187.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever for main.js).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (and 68f's wording limits).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none.
- **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`): constants; Omar can change them.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers.

## Checks for Omar
1. **Press these keys for 68b2** (`pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it):
   - Set two reminders first: on the live list, UP to the header, OK on "Guide"; RIGHT to the next programme, OK, OK ("Reminder set"), Back; RIGHT once more, OK, OK, Back; Back to the list.
   - UP to the header, RIGHT to the gear (Settings), OK. DOWN four times to "Reminders" (under "Channels"): "The programmes Lablo reminds you of, a minute before they start". OK.
   - The page: "Reminders", a line saying OK removes one, and two rows in time order: each title, and under it the channel, the day and the times.
   - OK on the first: a dialog with its title and line, "Remove reminder" focused, "Cancel" beside it. RIGHT, OK (Cancel): both rows stay. OK, Back: both stay.
   - OK, OK (Remove reminder): the row goes; the other is first and focused. Back, Back.
   - The removed one's minute comes with no card; the other's card comes a minute before it starts (Back dismisses it).
   - Settings › Reminders again: "You have no reminders. In the guide, open a programme to come and choose "Remind me"."
   - `?locale=ar-SA`: the same, mirrored ("التذكيرات"; the line "… من 7:00 م إلى 8:00 م"; "حذف التذكير" / "إلغاء"; LEFT moves to "إلغاء").
   - Settings › Player › Accessibility › Larger text: the page's rows taller, nothing cut.
2. **Press these keys for 68b1:**
   - On the live list, UP to the header, OK on "Guide". Pick a channel whose next programme starts within a few minutes. RIGHT (LEFT in Arabic) to that programme, OK: the details open with "Remind me" first and focused.
   - OK: it says "Reminder set"; OK again: "Remind me"; OK once more: "Reminder set". Back.
   - A minute before the programme starts, a card comes over whatever is on screen: "Starting in 1 minute", the title, the channel and the times, "Watch" focused, "Dismiss" beside it. Keys don't reach the screen under it.
   - OK on "Watch": the channel plays. Back: the screen you were on.
   - Set another, and press Back on its card: it goes, nothing plays.
   - Set one, then reload the page (F5) after that programme has started: "On now" shows at once.
   - `?locale=ar-SA`: the same, mirrored ("ذكّرني" / "تم ضبط التذكير"; the card "يبدأ بعد دقيقة" with "شاهد" and "تجاهل").
3. **Press these keys for 67d2:** Settings › Player, DOWN to "Sleep timer" (the seventh row), RIGHT once: "30 minutes". Rest on a channel: the box plays it. Leave the remote for 30 minutes: the box empties with "The sleep timer has ended. Press any button to play it again."; any button brings it back. `?locale=ar-SA` the same (LEFT steps the timer).
4. **Press these keys for 67d1:** hold DOWN on the live list (nothing plays while the focus moves); CH− a dozen times quickly; OK then Back (the same channel in the box); LEFT to the rail (RIGHT in Arabic): the box empties.
5. **Press these keys for 67c2:** Settings › Player › "Preview while browsing" (the ninth row) Off: the list fills the width with "Next · …", OK plays full screen, Back stops it. On again: the box beside the list.
6. **Press these keys for 67c1** (`pnpm mock:media` once):
   - rest on "Lablo Test 1 SMPTE": bars in the box;
   - OK: full screen, no gap; Back: the bars still moving in the box;
   - "Lablo Radio Test" doesn't preview, and neither does an unlocked 18+ channel;
   - `?locale=ar-SA`: the box on the left.
7. **Press these keys for 67b2:** rest on "Lablo Test 1 SMPTE"; DOWN quickly through a few rows; Settings › Player › Accessibility › Larger text (long names end in "…").
8. **Press these keys for 66f** (`pnpm mock --scenario catchup-lag`): on "Lablo Test 1 SMPTE" live, in the first half of a minute, press `i`, then LEFT: the picture from about 2–3 minutes back. More in RELAY's row 187.
9. **Press these keys for 66e, 66d and 66c:** `r` shows "5 min behind live" and "Go live"; Space pauses with "1 min behind live"; "Start over" at the end of the programme's line. More in RELAY's rows 184–186.
10. **66a:** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today>:<last hour UTC>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now.
11. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
12. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
13. **The connection speed (64b):** Settings › Check the connection with the config stand-in shows "Fast enough for 4K".
14. **The funnel (63a/63b):** `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen; `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
15. **The extras worker (62b):** `__LABLO_TEST__.scanGuides('news').then(console.log)`.
16. **On the real TVs (66g, 67e, 68g and what's open since 61):** install today's main on the LG and the Samsung. Check:
    - the preview box, and OK/Back without a black flash;
    - "Preview while browsing" off;
    - whether the TV's screensaver comes after a rested preview;
    - a reminder's alert over the playing picture, and its Watch;
    - Settings › Reminders;
    - the guide, Settings and the player once;
    - PLAY/PAUSE twice, RW, "Go live", a 10+ minute pause;
    - Arabic.
    A leg does this when a TV answers by itself.
17. **Press these keys for 61d:** `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
18. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
19. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
20. **Audio Guidance** on an LG that offers it (part of step 86).
21. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read:
    - 64b's speed words;
    - 66c: "ابدأ من البداية";
    - 66d: "متأخر عن البث المباشر بـ… دقيقة", "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر";
    - 66e: "انتقل إلى البث المباشر";
    - 66f: "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر";
    - 67b2: "تعذّر تشغيل هذه القناة هنا. اضغط «موافق» لفتحها.";
    - 67c2: "المعاينة أثناء التصفح", "تشغّل القناة المحددة في مربع بجانب القائمة";
    - 67d2: "لم يُضغط أي زر منذ مدة. اضغط أي زر لتشغيلها مجددًا.", "انتهى مؤقّت النوم. اضغط أي زر لتشغيلها مجددًا.";
    - 68b1: "ذكّرني", "تم ضبط التذكير", "لديك 100 تذكير. احذف واحدًا منها لإضافة آخر.", "يبدأ بعد دقيقة", "يُعرض الآن", "{title} على {channel}، {times}.", "برنامج على {channel}، {times}.";
    - 68b2: "التذكيرات", "البرامج التي يذكّرك بها لابلو قبل بدئها بدقيقة", "يذكّرك لابلو قبل بدء كل برنامج بدقيقة ما دام مفتوحًا. اضغط «موافق» على أحدها لحذفه.", "ليس لديك أي تذكير. افتح في الدليل برنامجًا قادمًا واختر «ذكّرني».", "تعذّرت قراءة تذكيراتك.", "بلا عنوان", "{channel} · {day} · من {start} إلى {end}", "حذف التذكير".
22. **Release:** `pnpm release:check --no-build`.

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
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
