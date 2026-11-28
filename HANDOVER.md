# Lablo IPTV: relay leg 179 opening prompt (written by leg 178, 2026-11-29)

You are leg 179 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–177** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–61 and 62a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 210 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 178 (this one) did step 62b, the extras worker, so step 62 is done.** PR #211 merged as `d3ec6f0` on green CI, twice 9/9 (media and engines ran). Tick commit `526117c`.
  - **What it is** (`packages/data/src/extras.worker.ts`, `extras-service.ts`, `guide-scan.ts`; architecture.md "Built in step 62b"):
    - a persistent worker beside the query worker, typed RPC, its own budget line (**32.7 KB of 150**). It opens the database at its first call.
    - **The walk** (`walkGuides`): every guide's current generation from `epg_meta` (rank order, then id), read-only, `SCAN_CHUNK` 100 buckets a transaction by `getAllKeys` + `getAll`. Each chunk's transaction reads the guide's meta first: a refresh committed mid-pass restarts that guide (at most `MAX_PASSES` 3, then `GuideScanError` `swapped`), a guide gone is dropped, and a pass answers only once whole. The ingest's `Throttle` runs between chunks (busy pause, a yield every 50 ms).
    - **No news of refreshes needed:** it reads `epg_meta` at each scan and in every chunk.
    - **The stand-in `scan({ query })`:** every title through `normalizeName`, AND words (`searchTerms`), counts per guide. Step 68c replaces the matching with core's `scanGuide(terms)`.
    - **The engine:** `startExtras()` (main.tsx's `startWith`, after `config.start()`, through the shared `apps/tv/src/data/after-paint.ts`), `scanGuides(request, cancel?)`, busy forwarded (and sent at once to a new worker while keys are down). A dead worker is reported as `extras`, ended, and replaced at the next call.
    - **Test hook:** `__LABLO_TEST__.scanGuides(query)`: counts only (guides, buckets, programmes, matched, restarts).
  - **The bench** (`test/guide-scan-150mb.media.test.ts`, media job): the 150 MB fixture, full tier, every live channel of the 200k playlist: **668,536 programmes in 34,748 buckets**.
    - One full scan: desktop about 1.2 s (18–21 calibrations); CI 1.6–2.6 s (8.9–12.5 calibrations).
    - `LABLO_SLOWDOWN=3` fails (54–58 on the desktop).
    - Budget **30**: the first CI run showed 36 sat too near CI's 3× (about 37.5).
  - **Sizes:** main.js Tizen 425.6 → 427.2 KB, webOS 411.9 → 413.5. settings.js 153.4, ar.js 50.9, app.css 118.1 and the other workers are unchanged.
- **You do step 63: setup-funnel telemetry (#14),** 63a the event first.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 63** (63a, 63b);
   - step 72's trial steps (`trial_day`, `locked`, `purchased` will join the funnel);
   - the last progress row (leg 178).
2. **docs/PLAN-2.md:** §5 (the telemetry rule: no URLs, hosts, channel names, credentials, IPs or TV key), §6.14.
3. **The code:**
   - `packages/protocol/src/telemetry.ts` (the event kinds: `app_start`, `ingest_done`, `play_result`, `stall`, `epg_match`, `capability`, `crash`) and `telemetry-buckets.ts` (main's schema-free half);
   - `packages/data/src/telemetry-service.ts` (the queue in `kv`, the install ID, the scrub);
   - `apps/tv/src/telemetry/telemetry-state.ts` and `telemetry-events.ts`, `usage-events.ts`;
   - `apps/web/src/server/telemetry.ts` (what the server keeps);
   - `e2e/telemetry.spec.ts`;
   - main.tsx: `telemetry.start()` is at lines 911 and 927 now (PLAN-2's "main.tsx:885" moved), `telemetry.load(telemetryOn(profile))` at 1000;
   - onboarding's telemetry note (grep `telemetry` in `apps/tv/src/onboarding/`).
4. **Memory:** iptv-web-backend-gotchas, iptv-zod-protocol-gotchas, iptv-tv-bundle-polyfills, iptv-data-layer-test-gotchas, iptv-legal-and-web-test-gotchas, mutation-script-windows, iptv-ui-test-gotchas.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `526117c` (tick 62b) and `d3ec6f0` (PR #211's merge).
   - origin/main is `d3ec6f0`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 63a, refine first** (write it into the step):
   - the `funnel` kind: `step` is `install`, `first_source`, `first_play` or `return_d7`, with room for 72's `trial_day`, `locked`, `purchased`;
   - "once per install": where the sent steps are remembered (the telemetry worker's `kv`, beside the install ID?), and what a backup restore or a wiped webOS does to them;
   - `return_d7`: how day 7 is measured (from `install`'s time, the TV's clock), and when it is checked;
   - the server's table or column (Prisma migration on the **dev** database only; nothing in production before step 34) and its tests;
   - the scrubber's tests (`packages/protocol` scrub) cover the new kind;
   - main.js must not grow zod: the kind's constants go in `telemetry-buckets.ts`.
3. **Build** under "Standard done":
   - write the failing tests first and see them fail;
   - run mutation by hand, with the list written first (memory mutation-script-windows: no outer `timeout`);
   - no new screen in 63a; e2e for the telemetry posts;
   - run `pnpm build:tv` and record the sizes.
4. **CI and merge:**
   - Run a secrets scan of `d3ec6f0..HEAD`.
   - Make the repo public, wait about 30 s, then push.
   - Run `gh pr create`, wait about 20 s, then start one background watcher.
   - Merge on green (a merge commit, branch kept), and make the repo private again at once.
   - Fetch, run `git merge --ff-only origin/main`, then tick 63a, add the progress row and commit.
5. **Then 63b** if the leg is light (sending from onboarding after its telemetry note; the runbook query in docs/runbooks/web.md; e2e: no URL, host or login in the posts, and nothing sent with reports off). Otherwise write leg 180's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `d3ec6f0`, then `526117c` (tick 62b), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 178 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`;
  - `dist/`: leg 178's clean build;
  - `.cache/fixtures` (with the 150 MB and 300 MB guides), `.cache/media`, `.cache/engines`;
  - `artifacts/`: the 21L tools, `artifacts/engines/`, `artifacts/probe61c/`, `artifacts/screenshots/`.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing is running: no mock, inspector, soak, watcher or vitest. The `lablo-web-postgres-1` container is the web app's dev database, not a leftover.

## Verified vs not
- **Verified (leg 178):**
  - PR #211's CI, twice, on a public run: engines chrome68 11m21s / 9m47s, media 12m15s / 10m56s (the bench passed on CI), e2e shards 8–12 min, throttled, unit, lint, web.
  - Locally:
    - lint and typecheck;
    - `pnpm test`: 9,754 passed (374 files), no timeouts;
    - full e2e: 269 passed in 12.2 min;
    - `e2e/extras.spec.ts`: the worker started by itself after the first paint (`page.workers()`); a scan of the mock's guide equal to the page's own count of the store;
    - `e2e/tv-bundle.spec.ts`: the store build's inlined worker answers from `file://` on both platforms;
    - the bench at budget 30: 18.1 passes, `LABLO_SLOWDOWN=3` 54.9 fails;
    - mutation: 39/39 killed (38 unit, 1 e2e);
    - `build:tv`: sizes as above.
  - `verify:engines` did not run locally: no row or list CSS changed; CI's engines job covered the worker in Chromium 68.
- **Not verified:**
  - the scan's time on the 2020 Samsung: step 68g;
  - an alert over AVPlay (Samsung) and over the LG's video plane: step 68g;
  - LG Audio Guidance reading the alert card: step 86;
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
- **A calibrated budget must sit below CI's 3× too.** CI's ratio ran lower than the desktop's (12.5 against 18–21 calibrations). Read CI's printed line from the job log: `gh run view <run> --json jobs` gives the media job's id, then `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs | grep -o '<prefix>.*'` (memory timing-budgets-calibrated).
- **A calibration must share the measured work's main costs.** One `getAll` plus a character loop swung 19–47; chunked reads in their own transactions plus `normalize('NFKD')` held 14–24.
- **`gh pr merge` got a GraphQL 500 and did not merge.** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` did (memory gh-api-500-pr-create).
- **`page.workers()` lists dev-server workers by module URL** (`extras.worker`): a check that a worker started by itself. Blob workers in the store build have no telling URL.
- **A new worker entry** needs: `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`'s record), and `workers.ts`. The build's budget line is automatic.
- **Mutation:** a vitest start costs about 30 s here; 38 single-file mutants took about 20 minutes in the background.

**Older, still true:**
- **Never wrap a mutation script in an outer `timeout`.** Per mutant use `Popen` + `communicate(timeout)` and `taskkill /T /F` on a timeout; restore in `finally`. After an odd run, `git diff` and look for stray vitest/tinypool node processes (Cursor's own node processes are not strays).
- **A python patch string interprets `\n` and `\\`.** Use Edit or Write for lines with backslashes (memory use-write-tool-for-doc-batches).
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it (`e2e/alerts.ts`).
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **A mutant that the code already makes equivalent means dead code:** remove the line rather than keep it.
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (each a polyfill).
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, fragments, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`.
  - Write ES2019, with UI text from the catalogs.
  - Workers have their own core-js and budget, but the same target.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`, not even `import type`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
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
  - Tizen main.js 427.2 of 500 KB;
  - settings.js 153.4 of 200;
  - ar.js 50.9 of 200;
  - workers: query 108.6, pair 106.9, backup 103.7, config 102.1, ingest 101.7, epg 79.7, telemetry 44.3, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.**
- **e2e and test limits:** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until it is listed. A `.github/` change runs every job; `packages/player/src/` and the data layer run the media job.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, wait about 30 s, and make it private right after. CI runs on pull requests only.
- **CI waits:**
  - Use one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`.
  - Wait about 20 s after `gh pr create` or a push, then check the watcher sees the new run's checks as pending.
  - CI has 9 checks. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`. Use `gh run rerun --failed`.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.7 GB free this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration and store submission needs his one-word OK. A Prisma migration in 63a goes to the dev database only.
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
1. **The extras worker (62b)**, in `pnpm dev` after onboarding with a source that has a guide, in the browser console: `__LABLO_TEST__.scanGuides('news').then(console.log)` prints the guides, buckets, programmes and matches. No screen uses it yet.
2. **The alert host (62a)**, in `pnpm dev` on the live screen, in the browser console:
   - run `__LABLO_TEST__.alert({id:'a', title:{en:'Starting in 1 minute', ar:'…'}, message:{en:'The news starts soon.', ar:'…'}, actions:[{id:'watch',label:{en:'Watch',ar:'…'}},{id:'dismiss',label:{en:'Dismiss',ar:'…'}}]}).then(console.log)`;
   - Up and Down do nothing; Right moves to Dismiss; OK logs `dismiss`;
   - with `?locale=ar-SA`, Left moves to the second button;
   - over the guide (G), Back logs `dismiss` and the guide stays;
   - over a playing channel, CH+ doesn't zap.
   - The full command, with the Arabic words, is in leg 177's progress row.
3. **The Chromium 68 build and ar.js on the real TVs:** install today's main on the LG and the Samsung. Open live, the guide, Settings and the player once. Switch to Arabic in Settings. A leg does it when a TV answers by itself.
4. **Press these keys for 61d** (`pnpm dev` or a TV):
   - start with `?locale=ar-SA` on a fresh profile: onboarding is in Arabic, with both titles;
   - in Settings › Language, pick العربية: one switch, no flash of English;
   - relaunch: the live screen opens in Arabic.
5. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
6. **On the Samsung:**
   - 39s7's inflow rule;
   - step 21's 50 zaps and 2 h soak;
   - step 58's Larger text and key icons.
7. **Audio Guidance** on an LG that offers it (part of step 86): it should read the alert card too.
8. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read.
9. **Release:** `pnpm release:check --no-build`.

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
  - Candidates:
    - 61, the repo's visibility rule;
    - 62, the text-fit check as the gate for any new screen or row;
    - 63, row or list CSS changes run `pnpm verify:engines --self-test` before CI;
    - 64, a screen that paints text awaits `loadLanguage` first (step 61d);
    - 65, a new overlay root over the app waits while the gate shows and goes into the text-fit walk (step 62a);
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–178 relying on CI's engines job for worker and boot changes: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b).
