# Lablo IPTV: relay leg 182 opening prompt (written by leg 181, 2026-11-29)

You are leg 182 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–180** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–64. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 240 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 181 (this one) did step 65a, the R2 and Upstash adapters** (PR #216, merged as `75ab8b6`; tick `fa29b1f`). Code only: no account, deploy or migration.
  - **No SDK:** AWS SigV4 by hand on `node:crypto` (`apps/web/src/server/sigv4.ts`, pure), tested against botocore's vectors (`apps/web/test/sigv4-vectors.py` regenerates them; made-up credentials).
  - **`R2BlobStore`** (`r2-blob-store.ts`): path-style to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com/<R2_BUCKET>/<key>`, region `auto`. Header-signed put, get and delete; a presigned PUT signs `content-length`; a presigned GET signs the host; 10 s per request.
  - **`UpstashRateLimiter`** (`upstash-rate-limiter.ts`): one REST `EVAL` per decision. The Lua sliding-window log decides exactly as the memory limiter does. 2 s per request; a failure gives a 503 (fail closed).
  - **`service-request.ts`:** each request's origin is checked before `fetch`, with `redirect: 'error'`, `cache: 'no-store'` and a timeout. `ServiceError` codes are the only thing in logs.
  - **`createServices`:** each real adapter when all its env names are set, the fake when none is, an error naming the missing ones otherwise. On Vercel all of them plus `LABLO_RATE_SECRET` are required.
  - **The lint:** `fetch` is allowed in exactly the two adapter files (`FETCH_ALLOWED_RULES`, the old `PHONE_API_RULES`).
  - **The contract suites** (`apps/web/test/contract/`) run against the fakes (`pnpm test`), the real services when their env is set (skipped otherwise, saying why), and **stand-ins**: versitygw (an S3 server that checks SigV4) and Redis behind serverless-redis-http (`pnpm web:stand-ins`, compose profile `stand-ins`).
  - **CI's web job now starts the stand-ins** (`LABLO_STAND_INS=1`): the signer and the script meet real servers on every web change.
  - Mutation 90/90. Detail: leg 181's progress row, RELAY step 65a's refinement, architecture.md "Built in step 65a", runbook web.md "The production adapters".
  - **Sizes:** no TV bundle changed (main.js Tizen still 428.1 KB).
- **The 3 riskiest changes merged this leg** (standing merge rule):
  1. CI's web job now pulls three third-party images: `versity/versitygw:v1.11.0`, serverless-redis-http pinned by digest, and `redis:7-alpine`. A registry outage or a pulled tag fails the web job.
  2. On Vercel, `createServices` now builds the real adapters once the env is set. Their first production use runs code that has only met stand-ins: R2's own answers, and whether R2 enforces a signed `content-length`, are unverified until step 34.
  3. `fetch` is allowed in two server files. The hosts are pinned by the env parsers and a runtime origin check, not by the lint.
- **You do step 65b: the production shape.** RELAY step 65b holds leg 181's notes (the CSP at build time, a `ping()` for health, the bucket's CORS and lifecycle as files, the speed test file, the stand-ins vs the pinned hosts).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 65** (65a's refinement; 65b with "Notes from leg 181");
   - step 34 (what Omar creates);
   - the last progress row (leg 181).
2. **docs/PLAN-2.md §5:** our servers never fetch provider URLs; fixed hosts only (ADR-016).
3. **docs/runbooks/web.md:** "The production adapters", "No outbound network", "The M3U file" (CORS and `connect-src`), "GET /v1/health". Also docs/runbooks/config.md, `speedTest` (the file's hosting).
4. **The code:**
   - `apps/web/src/server/health.ts` and `src/app/v1/health/route.ts`;
   - `apps/web/next.config.ts` (`PHONE_CSP`, `pageHeaders`);
   - `apps/web/src/server/services.ts`, `blob-store.ts`, `rate-limit.ts`, `r2-blob-store.ts` and `upstash-rate-limiter.ts`;
   - `apps/web/test/health.test.ts` and `phone-catalog.test.ts` (it pins the CSP).
5. **Memory:** iptv-web-backend-gotchas (leg 181's stand-in lessons at the end), iptv-legal-and-web-test-gotchas, iptv-parser-test-patterns, mutation-script-windows, iptv-relay-overlap-ci, iptv-repo-public-lablo.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `fa29b1f` (tick 65a) and `75ab8b6` (PR #216's merge).
   - origin/main is `75ab8b6`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 65b, refine first** (write it into the step):
   - **`next build` with the production env names** (made-up values) must pass, and the phone page's CSP must then carry R2's origin. `headers()` runs at build time, so Vercel's build env needs `R2_ACCOUNT_ID`.
   - **`/v1/health` over both services:** e.g. a `ping()` on each interface (R2: a signed GET of a key that never exists, where 404 = up; Upstash: `["PING"]`). The body says up or down per service, never why.
   - **The bucket's config as files:** the lifecycle rule (`pair/` after 1 day) and CORS (PUT from the phone page's origin, GET from any). Check wrangler's `r2 bucket lifecycle` and `r2 bucket cors` file formats on Cloudflare's docs; quote what you rely on.
   - **The env table and a deploy checklist** in web.md. Include the speed test file (`test/speed-25mb.bin`, 25,000,000 random bytes, CORS `*`, no browser cache, a CDN cache key that ignores the query) and the test stream.
   - **Step 34's list** says exactly what Omar creates: R2 bucket and API token (read and write on that bucket), Upstash database, `LABLO_RATE_SECRET`, plus what 34 already lists.
3. **Build** under "Standard done":
   - failing tests first, *run* before the code;
   - mutation by hand with the list written first. Reuse `artifacts/mutate63a.py`'s runner through importlib, as `artifacts/mutate65a.py` does. That file sets `LABLO_STAND_INS=1` before the import, for a `stand` group;
   - `pnpm web:stand-ins` (stopped at the end of leg 181), then `LABLO_STAND_INS=1 pnpm test:web` against the dev Postgres (`lablo-web-postgres-1`);
   - `pnpm build:web`.
4. **CI and merge:**
   - Run a secrets scan of `75ab8b6..HEAD` (env names only; no real keys in tests).
   - Make the repo public, wait about 30 s, then push.
   - Run `gh pr create`, wait about 20 s, then start one background watcher.
   - Merge on green (a merge commit, branch kept), and make the repo private again at once.
   - Wait about 20 s, then fetch, run `git merge --ff-only origin/main`, tick 65b and step 65, add the progress row and commit.
5. **Then step 66** (phase 13: start over, and pause and rewind on live; 7 legs; PLAN-2 §6.5): only if the leg is light, and refine 66a first. Otherwise write leg 183's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `75ab8b6`, then `fa29b1f` (tick 65a), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose` (step 65a needed none).
- **The relay run:** session 181 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 181's build);
  - `dist/`: leg 180's build of 64b (no TV change since);
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`: `mutate63a.py` (the runner), `mutate64a.py`, `mutate64b.py`, `mutate65a.py` with `mutate65a-unit.log` and `mutate65a-stand.log`, `verify65a.log`, the 21L tools, `artifacts/probe61c/`, screenshots.
- **Docker:** `lablo-web-postgres-1` is up (the web app's dev database, not a leftover). The stand-in containers (`lablo-web-s3-1`, `-redis-1`, `-redis-rest-1`) are stopped; `pnpm web:stand-ins` starts them in seconds. The images `versity/versitygw:v1.11.0`, `hiett/serverless-redis-http` and `redis:7-alpine` are pulled.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing else is running: no mock, inspector, soak, watcher or vitest.

## Verified vs not
- **Verified (leg 181):**
  - **PR #216:** CI 9/9 green after one `rerun --failed` of `media`, which failed on the known flake `epg-declared-300mb` ("first: 1.198 calibrations, budget 0.9"). The web job started the stand-ins in about 6 s and ran `contract.web.test.ts` 12/12, none skipped.
  - **Locally:**
    - lint and typecheck;
    - `pnpm test`: 9,922 passed, 1 failed. The failure, `test/tv-data-engine-extras.test.ts` "tells a started extras worker of each busy change", passed 3/3 alone: a load flake in untouched code;
    - `build:web`;
    - `LABLO_STAND_INS=1 pnpm test:web` 112/112;
    - mutation 90/90 (81 unit, 9 against the stand-ins, each beside a passing control).
  - **Tests were written first and seen failing** before the code (7 files).
- **Not verified:**
  - **the adapters against R2 and Upstash themselves** (needs step 34's accounts: then `pnpm test` with the `R2_*` and `UPSTASH_*` names set in the shell runs the contract against them), and whether R2 enforces a signed `content-length` (versitygw does);
  - **the adapters inside Next's patched `fetch` on Vercel** (step 34's first deploy);
  - the speed test on Chromium 68 and the TVs (64b): a LAN config naming the mock's `/speedtest/25000000`, then Settings › Check the connection on the LG and the Samsung (`artifacts/21L-tools`);
  - Lablo's real CDN file and its CORS and cache settings (65b, step 34);
  - the funnel and onboarding sends on a real TV (63a/63b);
  - the scan's time on the 2020 Samsung, and an alert over AVPlay and over the LG's video plane: step 68g;
  - LG Audio Guidance reading the alert card: step 86;
  - ar.js and the 68-targeted build on the real TVs, and the Tizen `.wgt` holding ar.js;
  - `AbortController`, `ResizeObserver` and `Intl.PluralRules` on the TVs themselves;
  - a 2026 Samsung's user agent;
  - Samsung Checkout's Partner question and LG's payment coverage;
  - the stores' view of trial-then-lock;
  - every leg estimate.
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **MinIO's images are gone** from Docker Hub and quay. versitygw is the S3 stand-in, configured by env only (apps/web/docker-compose.yml).
- **Stand-in quirks:**
  - serverless-redis-http answers 400 without `content-type: application/json`;
  - S3 CreateBucket outside us-east-1 needs a `<CreateBucketConfiguration><LocationConstraint>auto</LocationConstraint></CreateBucketConfiguration>` body (`readyStandIns` sends it).
- **`pnpm web:stand-ins` names its three services.** CI already runs Postgres as a service container on 54329; a bare `--profile stand-ins up` would start compose's Postgres too.
- **The stand-ins can't go through the env parsers:** those pin R2's and Upstash's hosts. A check of the built app against the stand-ins would need a test-only seam. Decide in 65b whether it's worth one.
- **botocore 1.43.85 is in the user's Python:** an independent SigV4 oracle (patch `botocore.auth.get_current_datetime`). `python -I` hides user site-packages: run without `-I`.
- **`new Response(body, {status: 204})` throws** (a null-body status). A fake `fetch` built that way fails inside the fake, and the adapter reads that as a network error.
- **An origin check by `startsWith(origin)` lets `https://host@host` through:** check the login too (the mutation run found it).
- **Writing the mutant list first found six test gaps before the run;** keep doing it.
- **A python patch turned `'\\t\\n'` into a real tab and newline** in a TS file. Write such lines with `String.fromCharCode(…)` or fix them with Edit (memory use-write-tool-for-doc-batches).
- **The web job ran 3m17s** with the stand-ins; a `.github/` change runs all 9 jobs.

**Older, still true:**
- **The Arabic catalog test refuses Latin letters** ("HD" and "4K" fail): use Arabic words, or pass Latin text as an argument.
- **Numbers on screen:** English groups thousands; ar-SA uses Latin digits. An e2e reading a number strips everything but digits and the point.
- **Don't read a page's line order right after it opens;** wait for a line with a positive match (`toHaveAttribute('data-tone', /^(ok|warn|info)$/)`).
- **Fake timers beside a listening server:** `vi.getTimerCount()` counts the server's keep-alive timers; test a body's timers in a file of its own.
- **Mutation:**
  - a test that computes with a constant can't kill a changed constant: pin the numbers;
  - a fast e2e kill needs an unmutated control run;
  - equivalent mutants hide in guards;
  - never wrap a mutation script in an outer `timeout`;
  - web mutants that only an e2e catches need `build:web` in their command.
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date; 0 gives an expired doc. A mid-test refresh needs a later `at`.
- **Python patch scripts:** write them with the Write tool into the job's tmp (heredocs with quotes break), use `newline=""`, run with `python -X utf8`.
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed:** `crypto-vectors.spec.ts` and `tv-bundle.spec.ts` read `dist/`.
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
- **The full `pnpm test` can fail timing tests under load** (`tv-data-engine-extras` this leg). Rerun those files alone before blaming a change.
- **TS 5.7+ `Uint8Array<ArrayBufferLike>` isn't a `BodyInit`:** cast `as Uint8Array<ArrayBuffer>`, as backup.ts and r2-blob-store.ts do.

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
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job. `packages/player/src/` and the data layer run the media job; an apps/tv-only change skips it. An `apps/web` change runs the web job (now with the stand-ins).

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only. A push to the branch with no PR open needs no flip.
- **CI waits:**
  - one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending.
  - CI has 9 checks. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb` (again this leg), `search-throttled`. Use `gh run rerun <run> --failed` once the whole run is done.
  - `gh run view --job N --log` can come back empty: `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` works.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (7.3 GB free this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Docker paths from Git Bash:** `MSYS_NO_PATHCONV=1 docker run …` when an argument is a container path (`/usr/local/bin/…`).
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. In step 65, env names only: never a key value, even a fake one that looks real (made-up strings like `lablo-test-secret-not-a-real-one` are fine).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration and store submission needs his one-word OK. Step 65b creates no account and deploys nothing; applying the bucket's CORS or lifecycle to a real bucket is step 34's.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider.

## Open decisions and gates
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). It isn't blocking. Omar can ask for it.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **The speed thresholds** (25 / 10 / 3 Mbit/s): constants in `speed-test.ts`; Omar can change them.
- **The limiter fails closed** (Upstash down gives 503 on every rate-limited route, the TV's telemetry and diag too). The relay chose it for pairing's sake. Omar can ask for fail-open on telemetry only. Not blocking.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **65a (optional, nothing on screen):** `pnpm web:stand-ins`, then `LABLO_STAND_INS=1 pnpm test:web apps/web/test/contract.web.test.ts` gives 12 passed. After step 34, with the `R2_*` and `UPSTASH_*` names set in the shell, `pnpm exec vitest run apps/web/test/contract.test.ts` runs the same suite against the real R2 and Upstash.
2. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally") naming `speedTest: {url: "http://127.0.0.1:<mock port>/speedtest/25000000", bytes: 25000000}`, opened with `?api=<its origin>`:
   - Settings › Check the connection: "Connection speed" under Internet says "Checking…", then "Measuring…" with a bar, then a speed and "Fast enough for 4K";
   - add `?kbps=1000` to the file's link and press "Check again": about 8 s of bar, then "Too slow for smooth video";
   - Back during the bar stops the download; in Arabic the words say الدقة الفائقة etc.
3. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile, in the browser console:
   - on the language screen, `await __LABLO_TEST__.sendTelemetry()` answers `null`;
   - on the consent screen it answers a send;
   - after a source and a play, `funnel` `install`, `first_source`, `first_play` once each. The query: `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
4. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
5. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
6. **The Chromium 68 build, ar.js and the speed line on the real TVs:** install today's main on the LG and the Samsung; open live, the guide, Settings (Check the connection with a LAN config naming the mock's file) and the player once; switch to Arabic. A leg does it when a TV answers by itself.
7. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
8. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
9. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
10. **Audio Guidance** on an LG that offers it (part of step 86).
11. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read, including 64b's speed words.
12. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec;
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - step 34's accounts and keys by 10 Dec. Step 65a's env names: `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 API token, read and write on that bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET` (at least 32 characters). He puts them in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them).
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry (step 86's list already does). The speed test downloads up to 25 MB per check: worth a line in the help text.
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates:
    - 61, the repo's visibility rule;
    - 62, the text-fit check as the gate for any new screen or row;
    - 63, row or list CSS changes run `pnpm verify:engines --self-test` before CI;
    - 64, a screen that paints text awaits `loadLanguage` first (step 61d);
    - 65, a new overlay root over the app waits while the gate shows and goes into the text-fit walk (step 62a);
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–181 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (step 64b);
    - 70, `pnpm web:stand-ins` and `LABLO_STAND_INS=1` belong in the commands table, and `apps/web` may call `fetch` only in `phone/api.ts` and the two adapter files (step 65a).
