# Lablo IPTV: relay leg 180 opening prompt (written by leg 179, 2026-11-29)

You are leg 180 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–178** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–62. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 225 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 179 (this one) did step 63, setup-funnel telemetry, in two PRs:**
  - **63a, the event** (PR #212, merged as `ca72cfe`): telemetry kind `funnel` `{kind, at, step}`, steps `install`, `first_source`, `first_play`, `return_d7`.
    - `FUNNEL_STEPS` is in the schema-free `packages/protocol/src/telemetry-buckets.ts`; step 72 appends `trial_day`, `locked`, `purchased` there.
    - Main reports `install` (each start), `first_source` (a catalog refresh with items, a 304's too) and `first_play` (a first frame; the test stream stays out), once a session each: `createFunnel` and `recordPlayer` in `apps/tv/src/telemetry/usage-events.ts`.
    - The telemetry worker keeps each step once per install ID in `kv` `telemetry.funnel` (written in the queue's transaction, deleted with the ID when reports go off) and adds `return_d7` itself at a send 7 days or more after the recorded install (`FUNNEL_RETURN_MS`, the TV's clock).
    - Server: a funnel row is `kind 'funnel'`, `data {step}`. **No migration** (`prisma migrate diff` against the dev database: empty).
  - **63b, sending from onboarding** (PR #213, merged as `aa5dae6`):
    - the sends start once the consent screen (it carries the telemetry note) is shown: `createOnboarding`'s new `noted` option, and `apps/tv/src/telemetry/onboarding-sends.ts`;
    - a start whose profile holds a consent answer starts them at once;
    - during onboarding `gated` is `onboardingSends`, so `disable-app` stops them;
    - the funnel's saved query is `apps/web/sql/funnel.sql`, run against Postgres by `apps/web/test/funnel.web.test.ts`, which also checks that web.md quotes it word for word.
  - Ticks: `290841d` (63a), `7ee4bab` (63b and step 63). Detail in leg 179's two progress rows and architecture.md "Built in step 63a" / "Built in step 63b".
  - **Sizes:** main.js Tizen 427.2 → 427.7 KB, webOS 413.5 → 414.0; telemetry worker 44.3 → 44.8; pair 107.0, config 102.2.
- **You do step 64: the connection speed test (#11),** 64a (the measurement) first.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 64** (64a, 64b);
   - the last two progress rows (leg 179).
2. **docs/PLAN-2.md:** §5 (rules every step keeps: our servers never fetch provider URLs; fixed store hosts only), §6.12 (speed test).
3. **The code step 64 names:**
   - `packages/protocol/src/config.ts` (`testStream`, the config doc's optional fields; `link` is https-only);
   - `packages/data/src/config-policy.ts`;
   - `apps/tv/src/settings/connection-check.ts` and `ConnectionPage.tsx` (step 40a/40b's page, with "Test stream");
   - the mock provider's static files (`apps/mock-provider/src/`);
   - `tools/sign-config` (`pnpm sign-config sign` takes only https links);
   - `e2e/player-media.spec.ts`'s "Test stream" test (a dev-signed config naming a mock URL).
4. **Memory:** iptv-tv-bundle-polyfills (main-safe code), iptv-zod-protocol-gotchas, iptv-ui-test-gotchas, iptv-text-fit-check (64b adds a row), iptv-player-settings-rows, mutation-script-windows, iptv-relay-overlap-ci.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `7ee4bab` (tick 63b) and `aa5dae6` (PR #213's merge).
   - origin/main is `aa5dae6`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 64a, refine first** (write it into the step):
   - the config field `speedTest {url, bytes}` beside `testStream` (optional, https, so older apps drop it);
   - how the TV downloads it: XHR (Chromium 68 and the TVs; `fetch` abort is weak on old engines), timed for at most 8 s with progress events, then `abort()`;
   - where the code lives (main.js budget 500 KB, 427.7 used; Settings code goes in settings.js, 153.4 of 200);
   - the verdict's thresholds for HD and 4K, written down with their source;
   - the mock's test file for dev and e2e, and how e2e times it (no ms budgets from this PC).
3. **Build** under "Standard done":
   - failing tests first;
   - mutation by hand with the list written first (a fast e2e kill needs an unmutated control run);
   - `pnpm build:tv` before the full e2e when protocol samples change (crypto-vectors reads `dist/`).
4. **CI and merge:**
   - Run a secrets scan of `aa5dae6..HEAD`.
   - Make the repo public, wait about 30 s, then push.
   - Run `gh pr create`, wait about 20 s, then start one background watcher.
   - Merge on green (a merge commit, branch kept), and make the repo private again at once.
   - Wait about 20 s, then fetch, run `git merge --ff-only origin/main`, tick, add the progress row and commit.
5. **Then 64b** (the "Connection speed" row on Check the connection, en and ar, text-fit at both sizes) if the leg is light. Build it uncommitted while 64a's CI runs (memory iptv-relay-overlap-ci). Otherwise write leg 181's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `aa5dae6`, then `7ee4bab` (tick 63b), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose` (63a needed none).
- **The relay run:** session 179 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`;
  - `dist/`: leg 179's build of 63b;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`: `mutate63a.py`, `mutate63b.py` (63b's imports 63a's runner), the 21L tools, `artifacts/probe61c/`, screenshots.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing is running: no mock, inspector, soak, watcher or vitest. The `lablo-web-postgres-1` container is the web app's dev database, not a leftover.

## Verified vs not
- **Verified (leg 179):**
  - **PR #212:** CI 9/9 green on the first run (engines 9m23s, media 12m15s, e2e shards 9m28s / 8m44s, throttled, unit, lint, web).
  - **PR #213:** 8 green, media skipped (no player or data change). The throttled job was red once on `search-throttled`: one change's worker part took 113 ms against 16–19 for the other 39, a runner outlier. It went green on `rerun --failed`.
  - **Locally:**
    - lint and typecheck;
    - `pnpm test` 9,768 passed (375 files);
    - `test:web`: telemetry 11/11 and funnel 3/3 against Postgres;
    - full e2e 275 passed (12.3 min, throttled included);
    - media e2e: `first_play` once, a zap none, the test stream none;
    - mutation: 63a 36/36, 63b 11/11.
  - `verify:engines` did not run locally: no row or list CSS changed, and CI's engines job covered the Chromium 68 build.
- **Not verified:**
  - the funnel and onboarding sends on a real TV (a TV check: install, add a source, play, hide; the posts need step 34's API, so read the queue in `kv` instead);
  - the scan's time on the 2020 Samsung: step 68g;
  - an alert over AVPlay and over the LG's video plane: step 68g;
  - LG Audio Guidance reading the alert card: step 86;
  - ar.js and the 68-targeted build on the real TVs;
  - the Tizen `.wgt` holding ar.js;
  - `AbortController`, `ResizeObserver` and `Intl.PluralRules` on the TVs themselves;
  - a 2026 Samsung's user agent;
  - Samsung Checkout's Partner question and LG's payment coverage;
  - the stores' view of trial-then-lock;
  - every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **After a visibility flip, wait about 20 s before any git call, in either direction.** A fetch right after going private answered 403 "Your repository is disabled", while `gh api repos/Omarmarei/Lablo --jq .disabled` said false; 20 s later it worked (memory iptv-repo-public-lablo).
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed.** `crypto-vectors.spec.ts` and `tv-bundle.spec.ts` read `dist/`. A chromium-project failure also leaves the throttled project's 9 tests "did not run".
- **`search-throttled` can flake on CI** (one slow query-worker change; read the `[search, …]` line for the slowest change). Rerun once.
- **A fast e2e mutant kill (4 s) needs a control:** run the same command unmutated, which should pass.
- **Equivalent mutants hide in guards.** A `for…in` over null or a primitive reads no number-valued entries, so a type guard before a value filter is redundant. Write `now - (x ?? now) >= LIMIT` rather than an untestable `x !== undefined &&`. When a guard in main.tsx can't be reached by e2e, move it into a small unit-tested module (as `onboarding-sends.ts`).
- **Overlap worked:** 63b was built, tested and mutated uncommitted while #212's CI ran. Hold the next step's RELAY.md edits until after the tick commit. Don't edit sources while a local e2e or mutation run is going (the dev server serves them live).
- **Python patch strings turn `\n` into a real newline.** In a mutation list written through a python patch, fix such lines with Edit (memory use-write-tool-for-doc-batches).
- **Bash heredocs containing quotes and backticks can break the shell** ("unexpected EOF"). Write the patch script with the Write tool and run it.

**Older, still true:**
- **A calibrated budget must sit below CI's 3× too.** Read CI's printed line from the job log (memory timing-budgets-calibrated).
- **`gh pr merge` can get a GraphQL 500 and not merge.** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works (memory gh-api-500-pr-create).
- **A new worker entry** needs: `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **Never wrap a mutation script in an outer `timeout`.** Use Popen + `communicate(timeout)` + `taskkill /T /F`, and restore the file in `finally`.
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (each a polyfill).
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`.
  - Write ES2019, with UI text from the catalogs.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **A bundle probe entry must live under `apps/tv`.** Delete it after the run.
- **The Write tool decodes `\uXXXX` escapes into raw characters.**
- **e2e on the dev server serves `apps/tv/src` live.** Never mutate app sources while e2e runs; a store-build mutant needs a `build:tv` before and after.
- **The full `pnpm test` can time out 30 s tests under load.** Rerun those files alone before blaming a change.
- **e2e hidden app:** `Object.defineProperty(document, 'hidden', …)` plus a `visibilitychange` event (`setHidden` in `telemetry.spec.ts` and `auto-next.spec.ts`).
- **The config server's telemetry stand-in:** `withServer(config, …)` in `telemetry.spec.ts`, `server.telemetry.posts`, `?api=<origin>`.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect` and `pnpm mock` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI (64b adds a row: check).
- **Budgets now:**
  - Tizen main.js 427.7 of 500 KB;
  - settings.js 153.4 of 200;
  - ar.js 50.9 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.2, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job. `packages/player/src/` and the data layer run the media job; an apps/tv-only change skips it.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending.
  - CI has 9 checks. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`. Use `gh run rerun <run> --failed` once the whole run is done.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.6 GB free this leg).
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
1. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile, in the browser console:
   - on the language screen, `await __LABLO_TEST__.sendTelemetry()` answers `null`;
   - on the consent screen it answers a send (`failed` without the dev API running, the events kept in `kv` `telemetry.queue`);
   - after a source and a play, the queue or posts hold `funnel` `install`, `first_source`, `first_play` once each.
   - The query: `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
2. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
3. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row. Up and Down do nothing; Right moves to Dismiss; OK logs `dismiss`.
4. **The Chromium 68 build and ar.js on the real TVs:** install today's main on the LG and the Samsung. Open live, the guide, Settings and the player once. Switch to Arabic. A leg does it when a TV answers by itself.
5. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile (onboarding in Arabic); Settings › Language › العربية (one switch, no flash of English); relaunch (live in Arabic).
6. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
7. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
8. **Audio Guidance** on an LG that offers it (part of step 86).
9. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read.
10. **Release:** `pnpm release:check --no-build`.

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
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry (step 86's list already does).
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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–179 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`).
