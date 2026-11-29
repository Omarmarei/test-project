# Lablo IPTV: relay leg 197 opening prompt (written by leg 196, 2026-11-29)

You are leg 197 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–195** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d and 68a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 375 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 196 (this one) checked and built 68b1, "Remind me" and the alert clock** (PLAN-2 §6.7). **68b1 is ticked.**
  - **Checked** (RELAY's block "Checked in leg 196" under 68b1):
    - Watch needs the channel's place: a new query call **`located({ key })`** (an `ItemRef` and the item, as `numbered`; `null` when no catalog holds it or it is locked now), then the search's `live.playFound`;
    - the player closes first, unless it already plays that channel live (then the alert only goes);
    - a reminder whose channel isn't found at alert time (gone, or locked now) **doesn't alert, and goes** (no locked channel's programme on screen);
    - the alert's words are fixed when it is queued; one rule for every late case (start-up, back from hidden, a late timer: alert at once while the programme hasn't ended).
  - **Built** (block "Built in leg 196"; architecture.md "Built in step 68b1"):
    - `apps/tv/src/reminders/`: `reminder-store.ts` (main's list: from the start's profile, changed at once with the worker's `applyReminderChange`, read again after the last edit), `reminder-clock.ts` (one timer a minute before the soonest, at most an hour ahead, none while hidden; Watch / Dismiss / timeout take the reminder out; `closed` and `replaced` keep it), `reminder-watch.ts`;
    - the details' `remind` action: "Remind me" first and focused for a programme to come, **"Reminder set"** once it has one (OK takes it out; "Don't remind me" pushed "Close" to a second row in English); the cap's line; the guide's `reminders` option;
    - en/ar words `details.remind`, `details.reminded`, `details.remindersFull`, `reminder.*`;
    - `applyReminderChange` is exported from `@lablo/data/client`.
  - **PR #232, merged as `1a3b187`** (green on the first run). Mutation 58/58. main.js Tizen 443.1 → 449.1 KB.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **No TV answered** (the LG timed out; the PC is on 192.168.1.x, not the Samsung's hotspot): **66g and 67e stay open** (`[needs TV]`).
- **Next: step 68b2, the Reminders page** (phase 14, PLAN-2 §6.7): "The Reminders page, in a lazy file, to see and remove them. **Done when:** standard done; its size in the row." Refine it first (where it opens from, its rows, an empty state), then build. It is a full UI step: build it alone in this leg.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 68** in full: "Refined in leg 195", 68a's "Built in leg 195", 68b1's "Refined in leg 195", "Checked in leg 196" and "Built in leg 196", and 68b2's line;
   - 67e (`[needs TV]`), 66g (`[needs TV]`);
   - the last progress rows (legs 195 and 196).
2. **docs/PLAN-2.md §6.7** (Reminders and Follow my team).
3. **docs/architecture.md:** "Built in step 68b1", "Built in step 68a", "Built in step 62a" (the alert host), and how an existing lazy file is built (grep "APP_LAZY", "Built in step 61d" for ar.js, "settings.js").
4. **For 68b2** (grep; line numbers drift):
   - `apps/tv/src/reminders/reminder-store.ts` (`list`, `remove`, `has`): the page reads and removes through it (main's list), so the clock and the dialog follow at once;
   - `apps/tv/src/lazy/lazy-file.ts` (`createLazyFile`: a loading screen, Back cancels) and how main loads settings.js (`createLazyFile<LoadedSettings>`, about line 820 of `main.tsx`);
   - `tools/build/src/` `APP_LAZY` (one line per lazy file) and memory iptv-store-build-test-copy;
   - where the page could open from: Settings (`apps/tv/src/settings/settings-items.ts`; pinned row counts in tests), the guide, or Home; decide in the refine and write why;
   - `e2e/reminders.spec.ts` (`stored(page)` reads the profile's reminders; `toMinuteBefore`), `e2e/text-fit.spec.ts` (every new screen at both sizes), `e2e/settings-rows.ts` if it opens from Settings.
5. **Memory:** iptv-ui-test-gotchas (legs 190–196), iptv-tv-bundle-polyfills (leg 196: no `@lablo/core` search.ts in main), iptv-i18n-on-demand, iptv-store-build-test-copy, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, mutation-script-windows, iptv-text-fit-check, iptv-tv-autonomous-muted, iptv-relay-overlap-ci, iptv-mock-provider-gotchas, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `310fa8a` (RELAY tick 68b1, leg 196's row), `1a3b187` (PR #232's merge), `c1338be` (68b1).
   - `origin/main` is `1a3b187`; `origin/relay/iptv-20261101-214120` is `c1338be` (the two docs commits on top are local only, as usual after a merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **66g/67e, only if a TV answers by itself:** `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv` (LG). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv). If one answers: install today's main, mute Lablo after every launch, run 66g's list, then 67e's box checks, 67c1's OK/Back on AVPlay and webOS's `<video>` plane, 67c2's off switch, 67d2's rest (the sleep timer at 30 minutes is the quickest), and 68b1's alert over AVPlay and the LG's `<video>` (68g's second half). Otherwise go on.
3. **Step 68b2.**
   - Refine first and write the block into RELAY ("Refined in leg 197"): where it opens from, its rows (title, channel name, day and times; the channel's name needs a look-up: `itemsByKey` for the page's keys, at most `KEY_ITEMS_MAX` 100 = `MAX_REMINDERS`), what OK on a row does (remove? a menu with "Remove reminder" and "Watch" for one on air?), the empty state, and how a removal shows (the store's `remove`).
   - Then tests first; the page's file in `APP_LAZY`; en/ar; e2e en/ar (make reminders through the guide as `reminders.spec.ts` does, or a new test hook); the text-fit check for the page (empty and with rows) at both sizes; a "press these keys" list; mutation with the list written first.
   - **Before CI, grep `e2e/` for long clock jumps** (`fastForward('0[4-9]`, `fastForward('1[0-9]`): a spec that stores a reminder and then jumps sees its alert take the keys. text-fit.spec takes its reminder out again for that reason.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `1a3b187..HEAD`;
   - make the repo public, wait about 30 s, push, `gh pr create`; wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, then grep `✘`), and the trace (`gh run download <run> --name playwright-report-N`); a known flake (memory iptv-ci-media-ffmpeg-apt): public again, `gh run rerun <run> --failed`; a real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main`, tick the step, add the leg's row, commit.
   - **The 3 riskiest changes** go in the final report (standing merge rule).
5. **After 68b2:** 68c (the guide scan), 68d (My teams), 68e (Remind me of all, maybe with 68f), 68g `[needs TV]`.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `310fa8a` (RELAY tick 68b1, leg 196's row) on `1a3b187` (PR #232's merge) on `c1338be` (68b1) on `63b1ef5` (leg 195's handover).
  - The remote branch is at `c1338be`; `origin/main` at `1a3b187`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 196 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 196's build of 68b1;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - `mutate68b1.py`, `mutate68b1-list.md` (with the run's notes), `mutate68b1-unit.log`, `-e2e.log`, `-rerun*.log`;
    - leg 196's logs: `e2e68b1-*.log`, `test68b1*.log`, `lint68b1.log`, `typecheck68b1.log`, `build68b1.log`;
    - screenshots: `artifacts/screenshots/reminder-*.png`, `artifacts/screenshots/text-fit/*-guide-details-*.png`;
    - the earlier runners (`mutate63a.py` is the base; `mutate67c1.py`…`mutate68b1.py` load it), `poly-probe.py` (leg 29's; its `bundle.generate` pattern no longer matches bundle.ts: see memory iptv-tv-bundle-polyfills, leg 196), the 21L tools, `artifacts/probe61c/`; `67b-ui.patch` and `67b2-draft/` (applied long ago: delete whenever).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 196):**
  - on CI: PR #232's first run green (9 checks: engines chrome68 9m31s, media 14m51s, e2e 11m28s and 13m31s, throttled 1m56s), merged;
  - locally: lint, typecheck; `pnpm test` 10,276 passed (389 files); e2e `reminders.spec.ts` (en, ar), guide, guide-mapping, settings-loading, alerts, guide-catchup (19 passed), text-fit (4; en normal failed once in its last step under 2 workers and passed alone); mutation 58/58; `build:tv`: main.js Tizen 449.1 KB, webOS 435.3, ar.js 53.4, settings.js 154.5, query worker 110.4, the rest unchanged.
- **Not verified:**
  - **Reminders on the TVs:** an alert over AVPlay and over the LG's `<video>` plane; Watch from an alert on a TV (68g).
  - **Whether a TV keeps timers while Lablo is hidden:** the clock re-arms on visible, so a minute missed while hidden alerts at once ("On now"), but a TV that suspends without a `visible` event would miss it.
  - **On the TVs:** 67b, 67c1, 67c2 and 67d2 on AVPlay and webOS's `<video>` plane (67e). Also everything since step 61, 66c–66f and 66g's whole list.
  - **Whether the TV's own screensaver comes** once a rested preview stops.
  - **Real providers:** HLS sessions counted against `max_connections` after their last segment; archive lag and refusals, paused live connections.
  - **Pointer users (LG Magic Remote):** pointer moves and the wheel don't count as keys for "Still watching?" or a preview's rest; a click is untested on a TV.
  - **Against the real services (step 34):** R2, Upstash, R2's CORS, a phone's upload.
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **Never import `keySource` (or anything from core's `search.ts`) into main:** Babel injects polyfills per file, and search.ts's typed-array `.sort`/`.set` brought `es.typed-array.*` and `array-buffer-view-core` into main.js (+5 KB minified, 15 KB rendered). `located` dropped its `sources` list for this.
- **Measuring main's modules now:** leg 29's `artifacts/poly-probe.py` no longer matches `bundle.ts` (`generate` takes `split ? SPLIT_OUTPUT : …` and returns chunks). Leg 196's probe patched `bundleIife` after `if (entry === undefined) throw …` to print `entry.modules` rows when `ZZ_PROBE=1` and `input` ends in `main.tsx`, called with `{ platform: 'tizen', split: true }`; run with `node --import tsx` from `tools/build/src/zz-poly-probe.ts`, then delete it. Before/after: copy the changed files aside, `git show HEAD:<f> > <f>`, probe, copy back. Core-js modules in main: 136.
- **The wide dialog's buttons wrap** (`flex-wrap: wrap`, about 1,104 px for the row): four buttons with "Don't remind me" went to two rows in English at normal size. Pick short labels for a toggle that changes width.
- **`page.clock.install()` before onboarding survives `page.reload()`:** the fake time carries on. After a reload the last channel watched resumes in the player (alerts then show over the player).
- **A redundant guard can't die in mutation:** check before the run whether a guard is covered by another (leg 196 found the clock's `disposed` and "still in the list" checks covered by forgetting the id) and remove it.
- **text-fit's last step** (the resumed player's Back, then `page.clock`) failed once under 2 workers locally; it passed alone and on CI.
- **Python patch scripts:** a bash heredoc still mangled `\\n` in a pattern this leg: always Write the script.

**Leg 195, still true:**
- **A new optional profile field touches five places:** its module; `profile.ts` (type, `ProfileEdit` kind, delete-when-empty); `source-removal.ts`; `index.ts` and `client.ts`; `check-backup`'s `KEPT_MARKERS` (pinned by `backupLeaks('{}')`).
- **`pnpm e2e:web --project=tv e2e/backup-api.spec.ts --workers=1`** with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef` runs locally in about 25 s.
- **Programme details exist only in the guide.** Search lists no programmes; 68d's matches will open the same dialog.
- **`DetailsTarget`'s times are the grid's** (UTC minutes after the tvg-shift).

**Leg 194, still true:**
- **A clock jump of 4+ hours with no key ends the live list's preview** (67d2): see `live-preview-rested` (`data-reason="idle"`), then INFO brings it back. Grep `e2e/` for long jumps before CI.
- **`page.clock.install()` works mid-test** when a `page.goto` follows: keep such a step last.
- **Text-fit's walk ends with the player**; a step after it starts from `player/…`.
- **The sleep timer row** is Settings › Player's row 6 (`player-settings-sleep`).
- **One background CI watcher only.**

**Leg 193, still true:**
- **A one-connection provider in an e2e:** `mock({ fixture: { ...f, accounts: f.accounts.map(...maxConnections: 1) }, media: new PlaceholderMedia({ liveIntervalMs: 20 }) })` with `f = loadServerFixture()`. Only live `.ts` counts.
- **The list's first preview can start before `settled(root)`:** take a request log's count at the test's start.
- **Seeded walks:** use the LCG's high bits.

**Leg 192, still true:**
- **`openSettings` (e2e/settings-rows.ts) presses UP once and expects the header:** call it from the list's row 0.
- **`html[data-preview]` is absent, not `off`, until a preview has run since the start.**
- **Settings › Player has 10 rows:** "Still watching?" row 5, the sleep timer row 6, "Preview while browsing" row 8, "Accessibility" row 9.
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
- **CI scope:** an `apps/tv/src/player` or `packages/player` change runs engines and media; an `e2e/` change runs every e2e job; a `packages/data` change runs all 9.
- **The Arabic catalog test refuses Latin letters**, and a plural in Arabic needs one in English too.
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
  - **Free:** `trim`, `.split(`, regex `.test`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`/`keys`, `padStart`, `.sort(`, `indexOf`, optional chaining, `Map`, Preact `effect`/`computed`, CSS `calc()`, `Number.isSafeInteger`.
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
  - Tizen main.js 449.1 of 500 KB (webOS 435.3);
  - settings.js 154.5 of 200;
  - ar.js 53.4 of 200;
  - workers: query 110.4, pair 107.0, backup 103.7, config 102.3, ingest 101.8, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after (also between two runs of one PR while you fix); wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending;
  - CI has 9 checks, about 13–16 min (media is last). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race. Use `gh run rerun <run> --failed` once the whole run is done (the repo must still be public). A failure in every locale of one spec is not a flake.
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
- **No team, league or broadcaster names** in the app, the tests or the store copy (68f's rule, PLAN-2 §6.7): use neutral programme titles in tests.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g and 67e are `[needs TV]`: legs skip them when no TV answers.

## Open decisions and gates
- **Leg 196's calls (reversible, none blocking):**
  - the toggle reads "Remind me" / "Reminder set" (OK on "Reminder set" takes it out), not "Don't remind me";
  - a reminder whose channel is gone or locked at alert time gives no alert and is taken out;
  - Watch closes the player first (a movie's place kept), unless it already plays that channel live;
  - `closed` (the clock disposed) keeps the reminder; Watch, Dismiss and a timeout take it out;
  - `located` has no source list (a removed source's catalog and reminders are gone with it).
- **Leg 195's calls:** a reminder keeps `end`; the channel by its key, no re-matching; the 100 cap refuses; an edit that changes nothing writes nothing; 68b split into 68b1 and 68b2; 68f may join 68e's leg.
- **Leg 194's calls:** the preview's rest count lives in the player's guard; the sleep timer's end also ends a preview; no prompt over the list; any key brings it back.
- **Leg 193's calls:** 67d split into 67d1 and 67d2; a preview keeps the whole retry ladder; previews still report `play_result`.
- **Leg 192's calls:** "Preview while browsing" in Settings › Player, on by default; off = the full-width list with its next column.
- **Leg 191's calls:** OK takes over only a still-on stream whose row request is unchanged; BACK alone keeps the stream; adult never previews.
- **Leg 190's and 67b's calls (reversible):** names cut before badges; the gate's stop ends a preview; 640×360 at the list's inline end; 600 ms of rest.
- **66f–66c's calls (reversible):** as in RELAY's rows 184–187.
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever).
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76 (and 68f's wording limits).
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route). Omar can ask for fail-open on telemetry only.
- **Preview deployments at step 34:** whether previews get their own database or none.
- **Start over's live edge** (2 minutes, `LIVE_EDGE_MS`): constants; Omar can change them.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (needs step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers.

## Checks for Omar
1. **Press these keys for 68b1** (`pnpm mock` and `pnpm dev`; add the mock's Xtream login as onboarding offers it):
   - On the live list, UP to the header, OK on "Guide". Pick a channel whose next programme starts within a few minutes (the grid shows the times). RIGHT (LEFT in Arabic) to that programme, OK: the details open with "Remind me" first and focused.
   - OK: it says "Reminder set"; OK again: "Remind me"; OK once more: "Reminder set". Back.
   - A minute before the programme starts, a card comes over whatever is on screen: "Starting in 1 minute", the title, the channel and the times, "Watch" focused, "Dismiss" beside it. Keys don't reach the screen under it.
   - OK on "Watch": the channel plays (its group shows on the list under the player). Back: the screen you were on.
   - Set another, and press Back on its card: it goes, nothing plays.
   - Set one, then reload the page (F5) after that programme has started: "On now" shows at once.
   - `?locale=ar-SA`: the same, mirrored ("ذكّرني" / "تم ضبط التذكير"; the card "يبدأ بعد دقيقة" with "شاهد" and "تجاهل").
2. **Press these keys for 67d2:** Settings › Player, DOWN to "Sleep timer" (the seventh row), RIGHT once: "30 minutes". Rest on a channel: the box plays it; leave the remote 30 minutes: the box empties with "The sleep timer has ended. Press any button to play it again."; any button brings it back. `?locale=ar-SA` the same (LEFT steps the timer).
3. **Press these keys for 67d1:** hold DOWN on the live list (nothing plays while the focus moves); CH− a dozen times quickly; OK then Back (the same channel in the box); LEFT to the rail (RIGHT in Arabic): the box empties.
4. **Press these keys for 67c2:** Settings › Player › "Preview while browsing" (the ninth row) Off: the list fills the width with "Next · …", OK plays full screen, Back stops it; On again: the box beside the list.
5. **Press these keys for 67c1** (`pnpm mock:media` once): rest on "Lablo Test 1 SMPTE" (bars in the box); OK (full screen, no gap); Back (the bars still moving in the box); "Lablo Radio Test" doesn't preview; an unlocked 18+ channel doesn't preview; `?locale=ar-SA` the box on the left.
6. **Press these keys for 67b2:** rest on "Lablo Test 1 SMPTE"; DOWN quickly through a few rows; Settings › Player › Accessibility › Larger text (long names end in "…").
7. **Press these keys for 66f** (`pnpm mock --scenario catchup-lag`): on "Lablo Test 1 SMPTE" live, in the first half of a minute: `i`, then LEFT: the picture from about 2–3 minutes back. More in RELAY's row 187.
8. **Press these keys for 66e, 66d and 66c:** `r` shows "5 min behind live" and "Go live"; Space pauses with "1 min behind live"; "Start over" at the end of the programme's line. More in RELAY's rows 184–186.
9. **66a:** `pnpm mock --scenario catchup-lag`; `curl -sI "http://127.0.0.1:8080/timeshift/lablo/lablo-test/120/<today>:<last hour UTC>-00/101.ts"` shows `X-Mock-Archive-End` two minutes before now.
10. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; then `pnpm build:web` and `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
11. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed.
12. **The connection speed (64b):** Settings › Check the connection with the config stand-in shows "Fast enough for 4K".
13. **The funnel (63a/63b):** `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen; `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
14. **The extras worker (62b):** `__LABLO_TEST__.scanGuides('news').then(console.log)`.
15. **On the real TVs (66g, 67e, 68g and what's open since 61):** install today's main on the LG and the Samsung; the preview box and OK/Back without a black flash; "Preview while browsing" off; whether the TV's screensaver comes after a rested preview; a reminder's alert over the playing picture and its Watch; the guide, Settings and the player once; PLAY/PAUSE twice, RW, "Go live"; a 10+ minute pause; Arabic. A leg does it when a TV answers by itself.
16. **Press these keys for 61d:** `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
17. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
18. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
19. **Audio Guidance** on an LG that offers it (part of step 86).
20. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read: 64b's speed words, 66c's "ابدأ من البداية", 66d's "متأخر عن البث المباشر بـ… دقيقة" and "لا تتوفر إعادة المشاهدة على هذه القناة: عودة إلى البث المباشر", 66e's "انتقل إلى البث المباشر", 66f's "هذا الجزء غير متوفر في أرشيف القناة بعد: عودة إلى البث المباشر", 67b2's "تعذّر تشغيل هذه القناة هنا. اضغط «موافق» لفتحها.", 67c2's "المعاينة أثناء التصفح" / "تشغّل القناة المحددة في مربع بجانب القائمة", 67d2's "لم يُضغط أي زر منذ مدة. اضغط أي زر لتشغيلها مجددًا." / "انتهى مؤقّت النوم. اضغط أي زر لتشغيلها مجددًا.", and 68b1's "ذكّرني", "تم ضبط التذكير", "لديك 100 تذكير. احذف واحدًا منها لإضافة آخر.", "يبدأ بعد دقيقة", "يُعرض الآن", "{title} على {channel}، {times}." and "برنامج على {channel}، {times}.".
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
