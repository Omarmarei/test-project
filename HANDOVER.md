# Lablo IPTV: relay leg 183 opening prompt (written by leg 182, 2026-11-29)

You are leg 183 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–181** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–64 and 65a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 250 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 182 (this one) did step 65b, the production shape, so step 65 is done** (PR #217, merged as `702c924`; tick `28ba066`). Code and docs only: no account, deploy or migration.
  - **The phone page's policy at build time** (`apps/web/next.config.ts`): `phoneCsp(r2)` and `buildR2Origin(env)`. With the build's `R2_ACCOUNT_ID`, `connect-src 'self' https://<id>.r2.cloudflarestorage.com`; without it `'self'` alone. One check shared with services.ts (`src/server/r2-origin.ts`). A malformed ID fails the build, and so does a Vercel build without one.
  - **CI's web job builds with every production env name** set to made-up values (the build step only). The phone and legal specs expect R2's origin through `LABLO_E2E_R2_ACCOUNT_ID` (job env); `e2e/support.ts` `BUILT_CSP`.
  - **`ping()` on `BlobStore` and `RateLimiter`:**
    - the fakes resolve;
    - R2 does a signed GET of `health/ping`: a 200 or a 404 for the object is up, `NoSuchBucket` is `R2_NO_BUCKET`, 403 is a refused key;
    - Upstash sends `PING` and expects `PONG`.
    - `get` and `delete` now fail on `NoSuchBucket` too (before, a misnamed bucket looked like "no backup").
  - **`GET /v1/health`** answers `{ok, db, blobs, limiter}`:
    - each check has 2 s, and they run at once; 200 only when all are up;
    - the services' answer is reused for 10 s per instance (`servicesCheck` in health.ts), since the route is public and each check is a paid call.
  - **The buckets' settings as code** (`apps/web/deploy/r2-bucket.ts`; `pnpm web:r2-config --origin https://<host> --out <dir> [--bucket …] [--public-bucket …]`) writes wrangler's files:
    - the lifecycle file: `pair/` and `contract/` go after 86,400 s;
    - the pairing bucket's CORS: a PUT from the page's origin, a GET from any with `content-length` exposed;
    - the public bucket's CORS: GET and HEAD from any.
    - Formats come from Cloudflare's docs, quoted in the runbook.
  - **Docs:** runbook web.md "Deploying" (what Omar makes, Vercel's env table, the order, the checks after deploy, an ffmpeg test-stream recipe checked here) and "`GET /v1/health`"; architecture.md "Built in step 65b"; **RELAY step 34 now lists exactly what Omar creates.**
  - **Mutation:** 73/73 (68 unit, 2 route, 3 against the stand-ins).
  - **Sizes:** no TV bundle changed (main.js Tizen still 428.1 KB).
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. **A Vercel build now fails without `R2_ACCOUNT_ID`.** The first deploy at step 34 needs it set for the build, not only the runtime. The page's policy is fixed at build, so a changed account needs a redeploy.
  2. **`/v1/health` now calls R2 and Upstash** (at most once per 10 s per instance) and answers 503 when either is down. Any uptime monitor pointed at it will see the services' outages too.
  3. **R2 `get`/`delete` now throw `R2_NO_BUCKET` on a 404 whose body says `NoSuchBucket`.** It was null/fine before. The detection rests on R2's XML body, checked on versitygw only until step 34.
- **Next: step 66** (phase 13: start over, and pause and rewind on live; 7 legs; PLAN-2 §6.5). Refine first, then 66a (the mock's archive of a programme in progress).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 66** (phase 13), with its "Refine first against" list;
   - the last progress row (leg 182).
2. **docs/PLAN-2.md §6.5** (start over, pause, rewind) and ADR-010 (catch-up).
3. **Step 66's files:**
   - `apps/tv/src/player/catchup.ts` (`inArchive`, `archiveDays`) and `player-state.ts` (seeking, keys);
   - `packages/core/src/catchup.ts`;
   - `packages/player/src/controller.ts` (pause, `KEEPS_SCREENSAVER_AWAY`);
   - `apps/tv/src/guide/guide-state.ts`;
   - `apps/mock-provider/src/streams.ts`, and the mock's scenarios and `faults.test.ts`;
   - architecture.md's "Built in step 25d";
   - runbook docs/runbooks/mock-provider.md (scenarios, fault syntax).
4. **Memory:** iptv-mock-provider-gotchas, iptv-ui-test-gotchas, iptv-text-fit-check, iptv-parser-test-patterns, mutation-script-windows, iptv-relay-overlap-ci, iptv-repo-public-lablo, iptv-player-settings-rows (if a row is added), iptv-tv-bundle-polyfills (main-safe code at 68).

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `28ba066` (tick 65b) and `702c924` (PR #217's merge).
   - origin/main is `702c924`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 66: refine first** (write it into the step, as 65b's refinement was):
   - check each "Refine first against" line still points at the right code (line numbers drift);
   - decide how 66a's `catchup_lag_s` scenario plugs into the mock's scenario and fault syntax (memory iptv-mock-provider-gotchas: Host-header URLs, the pinned clock, per-test catalogs);
   - say which e2e and text-fit checks 66c–66e need (new buttons in the info bar and the guide's OK menu, "behind live").
3. **Build 66a** under "Standard done":
   - failing tests first, *run* before the code;
   - the mutant list written first, reusing `artifacts/mutate63a.py`'s runner through importlib as `artifacts/mutate65b.py` does;
   - the runbook's scenario list.
   66a is mock-only: the media job runs only if the player or data layer changes.
4. **CI and merge** per memory iptv-repo-public-lablo:
   - a secrets scan, then make the repo public, wait about 30 s, push, `gh pr create`;
   - wait about 20 s, then one background watcher;
   - merge on green (a merge commit, branch kept), and make the repo private again at once;
   - wait about 20 s, then fetch, `git merge --ff-only origin/main`, tick the step, add the row, commit.
5. **Then 66b** if the leg is light; otherwise write leg 184's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `702c924`, then `28ba066` (tick 65b), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose` (65a and 65b needed none).
- **The relay run:** session 182 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, and `apps/web/.next`: leg 182's build, made **with the made-up production names**, so its `/p` policy names `https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com`. A local `pnpm e2e:web` against it needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`, or run `pnpm build:web` first;
  - `dist/`: leg 180's build of 64b (no TV change since);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - the mutation scripts: `mutate63a.py` (the runner), `mutate64a.py`, `mutate64b.py`, `mutate65a.py`, `mutate65b.py`;
    - their logs: `mutate65b-unit.log`, `mutate65b-unit-rerun.log`, `mutate65b-db-stand.log`, `verify65b-test.log`;
    - the r2 config sample `artifacts/r2/`, the test-stream sample `artifacts/test-stream/`;
    - the 21L tools, `artifacts/probe61c/`, screenshots.
- **Docker:** `lablo-web-postgres-1` is up (the web app's dev database). The stand-ins (`lablo-web-s3-1`, `-redis-1`, `-redis-rest-1`) are stopped; `pnpm web:stand-ins` starts them in seconds.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, soak, watcher, vitest or `next start`.

## Verified vs not
- **Verified (leg 182):**
  - **PR #217:** CI 9/9 green on the first run. The web job (3m12s) built with the production names, and the specs found R2's origin in the policy. Media took 12m15s and engines 9m29s.
  - **Locally:**
    - lint and typecheck;
    - `pnpm test`: 9,982 passed, none failed;
    - `LABLO_STAND_INS=1 pnpm test:web`: 118/118;
    - `VERCEL=1 next build` without the ID fails with the message;
    - `next build` with all production names passes, and `routes-manifest.json` has R2's origin on `/p`, `/terms` and `/privacy`;
    - `e2e:web --project=phone`: 24/24, and a control run without the e2e ID fails;
    - `next start`: `/v1/health` gives 200 with all four up;
    - mutation 73/73.
  - **Tests were written first and seen failing** before the code.
- **Not verified:**
  - **Against the real services (step 34):** the adapters and their pings against R2 and Upstash themselves; whether R2 enforces a signed `content-length`; R2's real `NoSuchBucket` body; the CORS file as wrangler reads it (`cors list`); the public bucket's Cache Rule; a phone's upload through R2's CORS; the adapters inside Next's patched `fetch` on Vercel.
  - **On the TVs:** the speed test on Chromium 68 and the TVs (64b); the funnel and onboarding sends on a real TV (63a/63b); ar.js and the 68-targeted build on the real TVs, and the Tizen `.wgt` holding ar.js; `AbortController`, `ResizeObserver` and `Intl.PluralRules` on the TVs themselves.
  - **Later steps:** the scan's time on the 2020 Samsung, and an alert over AVPlay and over the LG's video plane (step 68g); LG Audio Guidance reading the alert card (step 86).
  - **Outside the code:** a 2026 Samsung's user agent; Samsung Checkout's Partner question and LG's payment coverage; the stores' view of trial-then-lock; every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **`next.config.ts` can import a relative TS module** (`./src/server/r2-origin`): Next compiles the config to a temporary `next.config.compiled.js`. Keep such modules import-free.
- **`headers()` runs at build** and lands in `.next/routes-manifest.json`: read that file to check a build's CSP. A throwing `headers()` stops `next build` early with the message.
- **CI's production env names go in the build step only.** In the job env they would reach `test:web` and `next start`, where a partial R2 set makes every route 503.
- **versitygw answers like R2:** `<Code>NoSuchBucket</Code>` with 404 for an object in a missing bucket, and 403 for a wrong secret. serverless-redis-http answers 401 for a wrong token.
- **A route module's module-level state persists across tests in one file** (the health route's 10 s reuse). Use `vi.resetModules()`, then `await import(route)`; the services stay on `globalThis` (`resetServices()`).
- **Writing the mutant list first found a gap again:** the route's wiring of the services check was untested. The run's one real survivor was `pairCors` called directly with a bad origin. Keep writing the list first.
- **Heredoc python patches broke twice** (TS template literals, `\n`). Write every patch script with the Write tool; Edit lines with backslashes.
- **Cloudflare R2's formats**, quoted with their URLs, are in web.md "Deploying" › "What Cloudflare's docs say". Lifecycle deletion happens "typically … within 24 hours" after the age.
- **`gh pr merge` worked first time** this leg (no GraphQL 500).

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
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date; 0 gives an expired doc.
- **Python patch scripts:** write them with the Write tool into the job's tmp, use `newline=""`, run with `python -X utf8`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed** (`crypto-vectors.spec.ts`, `tv-bundle.spec.ts` read `dist/`).
- **`search-throttled` can flake on CI:** rerun once.
- **A calibrated budget must sit below CI's 3× too** (memory timing-budgets-calibrated).
- **`gh pr merge` can get a GraphQL 500 and not merge.** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works.
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`.
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining.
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
  - Tizen main.js 428.1 of 500 KB;
  - settings.js 156.0 of 200;
  - ar.js 51.5 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job. `packages/player/src/` and the data layer run the media job; an apps/tv-only change skips it. An `apps/web` change runs the web job (with the stand-ins, and the production-named build).

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only. A push to the branch with no PR open needs no flip.
- **CI waits:**
  - one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending.
  - CI has 9 checks. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`. Use `gh run rerun <run> --failed` once the whole run is done.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.2 GB free this leg).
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
- **Preview deployments at step 34:** whether previews get their own database or none (without the services they answer 503). Step 34's call.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **65b (nothing on screen):**
   - `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2` writes three JSON files and prints the wrangler commands;
   - `pnpm build:web`, then `pnpm --filter @lablo/web start`; http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`;
   - after step 34: the runbook web.md "Deploying" checklist, top to bottom.
2. **65a (optional):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 17 passed. After step 34, with the `R2_*` and `UPSTASH_*` names set in the shell, `pnpm exec vitest run apps/web/test/contract.test.ts` runs the suite against the real R2 and Upstash.
3. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally") naming `speedTest: {url: "http://127.0.0.1:<mock port>/speedtest/25000000", bytes: 25000000}`, opened with `?api=<its origin>`:
   - Settings › Check the connection: "Connection speed" says "Checking…", then "Measuring…" with a bar, then a speed and "Fast enough for 4K";
   - add `?kbps=1000` to the file's link and press "Check again": about 8 s of bar, then "Too slow for smooth video".
4. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile: `await __LABLO_TEST__.sendTelemetry()` answers `null` on the language screen and a send on the consent screen. The query: `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
5. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
6. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
7. **The Chromium 68 build, ar.js and the speed line on the real TVs:** install today's main on the LG and the Samsung; open live, the guide, Settings and the player once; switch to Arabic. A leg does it when a TV answers by itself.
8. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
9. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
10. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
11. **Audio Guidance** on an LG that offers it (part of step 86).
12. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read, including 64b's speed words.
13. **Release:** `pnpm release:check --no-build`.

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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–182 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a);
    - 71, `pnpm web:r2-config` belongs in the commands table, and a Vercel build needs `R2_ACCOUNT_ID` (step 65b).
