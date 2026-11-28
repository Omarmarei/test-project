# Lablo IPTV: relay leg 178 opening prompt (written by leg 177, 2026-11-28)

You are leg 178 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–176** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–61. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 200 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 177 (this one) did step 62a, the alert host.** PR #210 merged as `210c43d` on green CI (8 pass, media path-skipped as designed). Tick commit `006c7c5`.
  - **What it is** (`apps/tv/src/alerts/`; architecture.md "Built in step 62a"): a card over every screen and the player, on its own root just before the gate's, `z-index` 25.
    - **The queue:** `ALERT_PRIORITY` high 2 (69e's pause and mute), normal 1 (reminders), low 0; then the oldest. A higher one takes the screen at once; the covered one waits unanswered. An id queued again takes its place.
    - **Answers** (a promise): a button's id, `timeout` (its `until`, wall clock), `closed` (the feature's `close()`) or `replaced`.
    - **Keys:** a window capture listener takes every key while one shows, as the gate's does. LEFT/RIGHT (mirrored in Arabic), OK answers the focused button, BACK the last. A key on it is the viewer's activity (main.tsx's `alertKey`: `live.activity()` and `player.activity()`).
    - **The gate first:** no alert shows while the gate shows a view.
    - **Screen reader:** the root is an always-present `aria-live="assertive"` region the card goes into (S11's Voice Guide evidence). A ticking countdown must stay out of it (69e).
    - **Words:** `text(i18n)` is asked at each paint in the language on screen. The gate and the alerts share the TV-locale wait (`apps/tv/src/i18n/tv-locale.ts`: `useTvLocale`, `pageI18n`).
    - **How a feature uses it (68b, 69e):** main.tsx's `alerts.show({ id, priority, actions: ['watch', 'dismiss'], text: (i18n) => ({ title, message, labels }), until })` returns `{ answer, close }`. Pass a `show` callback into the feature's state module.
    - **Test hook:** `__LABLO_TEST__.alert({ id, priority, title, message, actions, until })`, words as `{ en, ar }`. `e2e/alerts.ts` has the helpers (`pushAlert`, `expectAnswer`, `expectShown`, `REMINDER`).
  - **Sizes:** main.js Tizen 420.8 → 425.6 KB, webOS 407.0 → 411.9. settings.js 153.4, ar.js 50.9 and the workers are unchanged.
- **You do step 62b: the `extras` worker.** Then step 63 (setup-funnel telemetry).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 62** and **62b**;
   - step 68 (68c's `scanGuide`) and step 69 (69a's prayer maths): what the worker will later run;
   - the last progress row (leg 177).
2. **docs/PLAN-2.md:** §6.0 (the extras worker), §6.7 (the scan) and §6.8.
3. **The code:**
   - `apps/tv/src/data/workers.ts`: how the app makes its workers;
   - `packages/data/src/query.worker.ts` and its client: the persistent worker with typed RPC to copy;
   - `packages/data/src/epg-store.ts` and `schema.ts`: `epg_meta` and the guide's generations;
   - how the query worker hears of a new guide generation today (the data engine's reload after an ingest);
   - `tools/build/src/bundle.ts` (the worker entries, `WORKER_PREFIX`) and `budgets.ts` (150 KB per worker);
   - `tools/bench/` (`bench.ts`, `src/suites.ts`) and `test/epg-declared-300mb.media.test.ts` (`LABLO_SLOWDOWN`, calibrations);
   - ADR-014.
4. **Memory:** iptv-data-layer-test-gotchas, iptv-bench-measurement, timing-budgets-calibrated, iptv-tv-bundle-polyfills, iptv-zod-protocol-gotchas, iptv-v8-substring-retention, mutation-script-windows.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `006c7c5` (tick 62a) and `210c43d` (PR #210's merge).
   - origin/main is `210c43d`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 62b, refine first** (write it into the step):
   - the worker's shape: persistent, typed RPC like the query worker; its build entry and its own 150 KB budget line in `build:tv`'s log;
   - reading the guide stores read-only: the current generation from `epg_meta`, read again after a guide refresh (find how that news reaches the query worker today and reuse it);
   - "after the first paint": where main.tsx starts it (the config schedule starts after the start screen paints: the same place?);
   - what 62b itself scans for the bench: 68c builds `scanGuide(terms)`, so decide the plumbing's stand-in (for example, one full pass over every programme title of the current generation, in chunks);
   - the bench: a `tools/bench` suite at the scale fixture (668k programmes), on the desktop and under `LABLO_SLOWDOWN`;
   - worker-only npm deps need `apps/tv/vite.config.ts` `optimizeDeps.include`; a new package needs `test/ci-changes.test.ts`.
3. **Build** under "Standard done":
   - write the failing tests first and see them fail;
   - run mutation by hand, with the list written first (memory mutation-script-windows: no outer `timeout`);
   - no UI, so e2e runs once in full (the start path changes) plus `e2e/tv-bundle.spec.ts`;
   - run `pnpm build:tv` and record the worker's size;
   - put the bench numbers in the progress row.
4. **CI and merge:**
   - Run a secrets scan of `210c43d..HEAD`.
   - Make the repo public, wait about 30 s, then push.
   - Run `gh pr create`, wait about 20 s, then start one background watcher.
   - Merge on green (a merge commit, branch kept), and make the repo private again at once.
   - Fetch, run `git merge --ff-only origin/main`, then tick 62b (and step 62), add the progress row and commit.
5. **Write leg 179's handover** for step 63 (setup-funnel telemetry, 63a the event).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `210c43d`, then `006c7c5` (tick 62a), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 177 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`;
  - `dist/`: leg 177's clean build;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`: the 21L tools, `artifacts/engines/`, `artifacts/probe61c/`, `artifacts/screenshots/` (leg 177's alert and text-fit shots).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing is running: no mock, inspector, soak, watcher or vitest. The `lablo-web-postgres-1` container is the web app's dev database, not a leftover.

## Verified vs not
- **Verified (leg 177):**
  - PR #210's CI on a public run: engines chrome68 9m27s, e2e 9m20s and 10m34s, throttled 1m44s, unit 3m02s, lint 1m26s, web 3m26s.
  - Locally:
    - lint and typecheck;
    - `pnpm test`: 9,715 passed (369 files), no timeouts;
    - full e2e: 259 passed in 10.6 min;
    - `e2e/alerts.spec.ts` 5: over live, the guide and the player in en and ar; the queue and `until`; the gate's notice first; a key on an alert restarts "Still watching?";
    - text-fit with the card in en and ar at both sizes;
    - mutation: 39/39 killed (34 unit, 5 e2e);
    - `build:tv`: sizes as above.
- **Not verified:**
  - an alert over AVPlay (Samsung) and over the LG's video plane: step 68g;
  - LG Audio Guidance reading the card: step 86;
  - ar.js and the 68-targeted build on the real TVs;
  - the Tizen `.wgt` holding ar.js (no Tizen CLI build ran);
  - `AbortController`, `ResizeObserver` and `Intl.PluralRules` on the TVs themselves;
  - a 2026 Samsung's user agent;
  - Samsung Checkout's Partner question and LG's payment coverage;
  - the stores' view of trial-then-lock;
  - every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **Never wrap a mutation script in an outer `timeout`.** It killed Python before its `finally`, and a mutant stayed in `alert-host.ts` until `git diff` showed it. Per mutant use `Popen` + `communicate(timeout)` and `taskkill /T /F` on a timeout. Give fake timers a runaway guard. After an odd run, `git diff` and end stray vitest/tinypool node processes (memory mutation-script-windows).
- **A python patch string interprets `\n` and `\\`.** It put a real newline into a script line, and broke a JS string. Use Edit or Write for lines with backslashes (memory use-write-tool-for-doc-batches).
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it (`e2e/alerts.ts`).
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.** It keeps reading the screen under it: that proves the keys never reached it. Read the card's focus from its buttons' `data-state`.
- **A mutant that the navigator already makes equivalent means dead code:** remove the line rather than keep it.

**Older, still true:**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (each a polyfill).
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, fragments, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`.
  - Write ES2019, with UI text from the catalogs.
  - Workers have their own core-js and budget, but the same target.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`. A test that needs Arabic missing does `delete LOADED.ar` and restores it in `afterEach`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`, not even `import type`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.** Otherwise it shows English to Arabic viewers.
- **Measure "is moving X worth it" with esbuild:** a re-exporting entry inside the folder, everything outside it external, minified, target chrome68.
- **A bundle probe entry must live under `apps/tv`.** Delete it after the run.
- **Probing the real engine:** use `artifacts/probe61c/run.ts`. Measure layout rather than trust `CSS.supports`.
- **Comment-only Dockerfile edits are cheap:** the apt layer stays cached.
- **Overlapping steps works:** build the next step uncommitted while CI runs (memory iptv-relay-overlap-ci).
- **The Write tool decodes `\uXXXX` escapes into raw characters.** Use `String.fromCharCode` in generated pages.
- **`cd` in a Bash call moves the session's directory.** Prefer `git -C` and absolute paths.
- **A mutation script and an engines run share the source tree.** **e2e on the dev server serves `apps/tv/src` live:** never mutate app sources while e2e runs. A store-build mutant needs a `build:tv` before the run and another after it.
- **The full `pnpm test` can time out 30 s tests under load.** Rerun those files alone before blaming a change.

**Driving the TVs:**
- **`performance.memory` is a coarse bucket on the TVs.** For the exact heap, use `node artifacts/21L-tools/heap.mjs 9998 --gc`. Only one inspector client at a time.
- **The LG's video is on its own hardware plane:** a screenshot of the player with the overlay hidden is blank.
- **`ares-inspect` drops** after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and screenshots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- **Processes outlive TaskStop:** end `ares-inspect` and `pnpm mock` by pid.

**Build and CSS:**
- **Component CSS can blind the old-engine seeds.** After a change to VirtualList, ListRow or row heights, run `pnpm verify:engines --self-test` before CI.
- **Budgets now:**
  - Tizen main.js 425.6 of 500 KB;
  - settings.js 153.4 of 200;
  - ar.js 50.9 of 200;
  - workers: query 108.6, pair 106.9, backup 103.7, config 102.1, ingest 101.7, epg 79.7, telemetry 44.3 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.**
- **e2e and test limits:** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until it is listed. A `.github/` change runs every job; `packages/player/src/` runs the media job.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, wait about 30 s, and make it private right after. CI runs on pull requests only.
- **CI waits:**
  - Use one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`.
  - Wait about 20 s after `gh pr create`.
  - CI has 9 checks; media skips without player changes.
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`. Use `gh run rerun --failed`.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (9.6 GB free this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration and store submission needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider.

## Open decisions and gates
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). It isn't blocking. Omar can ask for it.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **The alert host (62a)**, in `pnpm dev` on the live screen, in the browser console:
   - run `__LABLO_TEST__.alert({id:'a', title:{en:'Starting in 1 minute', ar:'…'}, message:{en:'The news starts soon.', ar:'…'}, actions:[{id:'watch',label:{en:'Watch',ar:'…'}},{id:'dismiss',label:{en:'Dismiss',ar:'…'}}]}).then(console.log)`;
   - Up and Down do nothing; Right moves to Dismiss; OK logs `dismiss`;
   - with `?locale=ar-SA`, Left moves to the second button;
   - over the guide (G), Back logs `dismiss` and the guide stays;
   - over a playing channel, CH+ doesn't zap.
   - The full command, with the Arabic words, is in leg 177's progress row.
2. **The Chromium 68 build and ar.js on the real TVs:** install today's main on the LG and the Samsung. Open live, the guide, Settings and the player once. Switch to Arabic in Settings. A leg does it when a TV answers by itself.
3. **Press these keys for 61d** (`pnpm dev` or a TV):
   - start with `?locale=ar-SA` on a fresh profile: onboarding is in Arabic, with both titles;
   - in Settings › Language, pick العربية: one switch, no flash of English;
   - relaunch: the live screen opens in Arabic.
4. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
5. **On the Samsung:**
   - 39s7's inflow rule;
   - step 21's 50 zaps and 2 h soak;
   - step 58's Larger text and key icons.
6. **Audio Guidance** on an LG that offers it (part of step 86): it should read the alert card too.
7. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read.
8. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec;
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - step 34's accounts and keys by 10 Dec.
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Sixty CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates: 61, the repo's visibility rule; 62, the text-fit check as the gate for any new screen or row; 63, row or list CSS changes run `pnpm verify:engines --self-test` before CI; 64, a screen that paints text awaits `loadLanguage` first (step 61d); 65, a new overlay root over the app waits while the gate shows and goes into the text-fit walk (step 62a).
