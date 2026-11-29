# Lablo IPTV: relay leg 181 opening prompt (written by leg 180, 2026-11-29)

You are leg 181 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–179** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–63. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 235 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 180 (this one) did step 64, the connection speed test, in two PRs:**
  - **64a, the measurement** (PR #214, merged as `bec6534`):
    - the config field `speedTest {url, bytes}` beside `testStream`: optional, `sign` takes only https, `bytes` 1,000,000 to 50,000,000 (the file's size, and the most a TV downloads); the policy gives `speedTest: {url, bytes} | null`;
    - `apps/tv/src/settings/speed-test.ts`: one XHR GET as a blob with `t=` the time added; it ends at the load, at `bytes`, at 8 s (`abort()`), or on `cancel()`. The speed runs from the first progress sample to the last, or over the whole time from the send when that window is under 500 ms. `speedVerdict`: 4K from 25 Mbit/s, HD from 10, SD from 3 (sources: Netflix help node 306, YouTube help 78358; reasons in the file and in RELAY step 64a);
    - the mock's `/speedtest/<bytes>[?kbps=N]` (random bytes, paced at N kbit/s at most);
    - the config runbook says how to host the file: random bytes, `Access-Control-Allow-Origin: *`, no browser cache, and a CDN cache key that ignores the query string.
  - **64b, the line** (PR #215, merged as `e793b0b`):
    - "Connection speed" on Settings › Check the connection, after the internet's line. It waits for the servers' answers, then shows "Measuring…" with a bar over 8 s, then "42 Mbit/s" and what that is enough for;
    - main passes `speed: { file: () => config.policy.value.speedTest }`. It is not tied to playback;
    - "Check again", leaving the page, the test stream and dispose stop it. The page's verdict is unchanged;
    - the Arabic words have no Latin letters: الدقة الفائقة / العالية / العادية.
  - Ticks: `df82142` (64a), `ed955bd` (64b and step 64). Detail is in leg 180's two progress rows and in architecture.md "Built in step 64a" and "Built in step 64b".
  - **Sizes:** main.js Tizen 427.7 → 428.1 KB, webOS 414.0 → 414.4; settings.js 153.4 → 156.0; ar.js 50.9 → 51.5; app.css 118.1 → 118.8; config worker 102.2 → 102.3.
- **You do step 65: the server's production adapters,** 65a (R2 and Upstash) first. It is code only: the accounts are step 34's.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 65** (65a, 65b), just after step 64;
   - the last two progress rows (leg 180).
2. **docs/PLAN-2.md:** §5 (rules every step keeps: our servers never fetch provider URLs; fixed store hosts only, ADR-016), and whatever §6 or §8 says about the server's production pieces (grep "R2", "Upstash", "step 34").
3. **The code step 65 names:**
   - `apps/web/src/server/blob-store.ts`, `rate-limit.ts` and `services.ts` (the interfaces and the fakes behind them);
   - `eslint.config.js` (the outbound-network rule: the lint must allow exactly the new hosts, in their two files only);
   - `docs/runbooks/web.md`.
4. **Memory:** iptv-web-backend-gotchas (Next 16, Prisma 7 config, `next start` outlives TaskStop, web mutants need `build:web`), iptv-legal-and-web-test-gotchas, iptv-zod-protocol-gotchas, iptv-parser-test-patterns (mutation; leg 180's notes), mutation-script-windows, iptv-relay-overlap-ci, iptv-repo-public-lablo.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git log --oneline -3` shows this handover's commit on top of `ed955bd` (tick 64b) and `e793b0b` (PR #215's merge).
   - origin/main is `e793b0b`, with no open PR.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **Step 65a, refine first** (write it into the step):
   - how S3 presigning for R2 works without an SDK that fetches anything else: a fixed host from env, SigV4 by hand or a small library (check what `apps/web` already depends on);
   - Upstash REST for the rate limiter (a fixed host), behind the existing interface;
   - `createServices` choosing the real adapters on Vercel when the env is set, the fakes otherwise;
   - the lint rule allowing exactly these hosts, in their two files only;
   - **contract tests:** one suite run against the fakes, and against the real services only when the env is set (CI has no such env: they skip there, and say so).
3. **Build** under "Standard done":
   - failing tests first, and *run* them before the code (leg 180's 64b tests were written first but first run with the code: say so if it happens again);
   - mutation by hand with the list written first. Reuse `artifacts/mutate63a.py`'s runner through importlib, as `mutate64a.py` does. Web mutants need `build:web` (memory);
   - `test:web` against the dev Postgres (`lablo-web-postgres-1`).
4. **CI and merge:**
   - Run a secrets scan of `e793b0b..HEAD` (env names only, never values; no real keys in tests).
   - Make the repo public, wait about 30 s, then push.
   - Run `gh pr create`, wait about 20 s, then start one background watcher.
   - Merge on green (a merge commit, branch kept), and make the repo private again at once.
   - Wait about 20 s, then fetch, run `git merge --ff-only origin/main`, tick, add the progress row and commit.
5. **Then 65b** (the production shape: `next build` with the production env names, `/v1/health` checking both services, the env table and a deploy checklist in the runbook, the R2 lifecycle rule for pairing files as config). Do it only if the leg is light; build it uncommitted while 65a's CI runs. **Put the speed test file's hosting into 65b's deploy checklist:** `test/speed-25mb.bin` (25,000,000 random bytes) and the test stream on Lablo's storage, with CORS `*`, no browser cache, and the CDN cache key ignoring the query (runbook config.md, `speedTest`). Otherwise write leg 182's handover.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Pushed: origin/main `e793b0b`, then `ed955bd` (tick 64b), then this handover's commit.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose` (step 64 needed none).
- **The relay run:** session 180 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`;
  - `dist/`: leg 180's build of 64b;
  - `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`: `mutate63a.py` (the runner), `mutate63b.py`, `mutate64a.py`, `mutate64b.py`, the 21L tools, `artifacts/probe61c/`, screenshots (`connection-speed-*.png`, `text-fit/*-settings-connection.png`).
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- Nothing is running: no mock, inspector, soak, watcher or vitest. The `lablo-web-postgres-1` container is the web app's dev database, not a leftover.

## Verified vs not
- **Verified (leg 180):**
  - **PR #214:** CI 9/9 green on the first run (engines 9m28s, media 12m22s, unit 3m12s, lint, web, e2e shards, throttled).
  - **PR #215:** CI green on the first run: 8 checks, media skipped (no player or data change), engines 9m56s.
  - **Locally:**
    - lint and typecheck;
    - `pnpm test`: 9,792 passed (64a), then 9,844 (64b), 378 files;
    - e2e after `build:tv`: crypto-vectors, tv-bundle, connection-check, config-gate, config-modes 27/27 (64a);
    - for 64b: connection-check, text-fit, tv-bundle, crypto-vectors, settings 25/26, then connection-check and text-fit 13/13 twice under load. The one failure was an ordering race in the new test, which was fixed;
    - mutation: 64a 52/52, 64b 27/27 (2 e2e against a passing control).
  - A full local e2e was **not** run: CI's two shards ran it on both PRs.
- **Not verified:**
  - **the speed test on Chromium 68 and the TVs:** the engines harness never opens Check the connection, so the XHR blob, the progress events and `abort()` are proven only in Playwright's modern Chromium. A TV check: a config stand-in on the LAN naming the mock's `/speedtest/25000000`, then Settings › Check the connection on the LG and the Samsung (the tools are in `artifacts/21L-tools`);
  - Lablo's real CDN file and its CORS and cache settings (step 34/65b);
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
- **The Arabic catalog test refuses Latin letters:** "HD" and "4K" fail. Use الدقة العالية / الفائقة / العادية, or pass Latin text as an argument (memory iptv-ui-test-gotchas).
- **Numbers on screen:** English groups thousands ("6,523 Mbit/s"); ar-SA uses Latin digits. An e2e reading a number strips everything but digits and the point.
- **Don't read a page's line order right after it opens.** It races the profile read under load. Read it after a state that implies every line is in.
- **Wait for a line with a positive match:** `toHaveAttribute('data-tone', /^(ok|warn|info)$/)`. A `not.toHaveAttribute(…)` proves nothing about whether the line exists.
- **Fake timers beside a listening server:** in a test file that also listens and `fetch`es, `vi.getTimerCount()` counts the server's or undici's keep-alive timers. Test a body's timers in a file of its own (memory iptv-mock-provider-gotchas).
- **Mutation:**
  - a test that computes with a constant can't kill a changed constant: pin the numbers;
  - a stale-result identity check dies only with a fake whose `cancel()` doesn't settle;
  - reuse leg 179's runner through importlib (memory iptv-parser-test-patterns).
- **`devSignedAnswer(doc(fields, at))`:** `at` is the doc's date. Passing 0 gives an expired doc (the app's config stays `none`). Refreshing a config mid-test needs a later `at` (`Date.now() + n`).
- **Python patch scripts:** write them with the Write tool into the job's tmp, then run them. A bash heredoc holding quotes broke again ("unexpected EOF").
- **Overlap worked again:** 64b was built uncommitted while #214's CI ran. RELAY.md edits for the next step waited until the tick commit.
- **After a visibility flip, wait about 20 s before any git call** (both directions); this leg's waits gave no 403.

**Older, still true:**
- **Before a full e2e, run `pnpm build:tv` if protocol samples changed:** `crypto-vectors.spec.ts` and `tv-bundle.spec.ts` read `dist/`.
- **`search-throttled` can flake on CI:** rerun once.
- **A fast e2e mutant kill needs a control:** run the same command unmutated; it should pass.
- **Equivalent mutants hide in guards.** Write `now - (x ?? now) >= LIMIT` rather than an untestable `x !== undefined &&`. Move a guard e2e can't reach into a small unit-tested module.
- **Python patch strings turn `\n` into a real newline.** In a mutation list written through a python patch, fix such lines with Edit.
- **A calibrated budget must sit below CI's 3× too** (memory timing-budgets-calibrated).
- **`gh pr merge` can get a GraphQL 500 and not merge.** `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` works.
- **A new worker entry needs:** `packages/data/package.json` exports, the `boundaries/entry-point` allow-list in `eslint.config.js`, `WorkerName` in engine.ts (and `engine-worker-error.test.ts`), and `workers.ts`.
- **Never wrap a mutation script in an outer `timeout`.**
- **`page.evaluate` awaits a returned promise.** Store an answer on `window` and poll it.
- **A root outside `#app` is invisible to `RemoteDriver.expectFocus`.**
- **Main-safe code at Chromium 68** (main.js, settings.js, ar.js; packages/player too):
  - **Avoid:** `JSON.stringify` (+4.9 KB), a `Uint8Array` value (+5.2 KB), `flat`/`flatMap` (+3.2 KB), `Object.fromEntries` (+2.3 KB), and `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn` (each a polyfill).
  - **Free:** `trim`, `.split(`, regex `.test`, `new RegExp`, `for…of`, spreads, destructuring, `finally`, `Object.values`/`entries`, `padStart`, `.sort(`, `indexOf`, optional chaining.
  - Write ES2019, with UI text from the catalogs.
- **vitest `setupFiles` share the test file's module instances.** `test/vitest-setup.ts` sets `LOADED.ar = AR`.
- **The root tsconfig checks `test/` and `e2e/` without JSX.** A module they import must not import `@lablo/ui`.
- **A new screen that paints text must `await loadLanguage(lang)` before `appI18n`.**
- **A bundle probe entry must live under `apps/tv`.** Delete it after the run.
- **The Write tool decodes `\uXXXX` escapes into raw characters.**
- **e2e on the dev server serves `apps/tv/src` live.** Never mutate app sources while e2e runs.
- **The full `pnpm test` can time out 30 s tests under load.** Rerun those files alone before blaming a change.
- **The config server's stand-in:** `startConfigServer`, `doc({...})` with `kill: []` (the harness doc's notice rule otherwise shows a card), `?api=<origin>`, `server.telemetry.posts`.

**Driving the TVs:**
- `performance.memory` is a coarse bucket on the TVs; for the exact heap use `node artifacts/21L-tools/heap.mjs 9998 --gc`. One inspector client at a time.
- The LG's video is on its own hardware plane: a screenshot of the player with the overlay hidden is blank.
- `ares-inspect` drops after 25 min to 2 h: run `pnpm tv inspect --webos tv` again. Check `ares-device --system-info --device tv` first.
- **Keys and shots on the LG:** `pnpm tv keys --webos …`, `pnpm tv shot --webos <png>`, `pnpm tv eval --webos @file.js`. Mute Lablo after every launch.
- Processes outlive TaskStop: end `ares-inspect` and `pnpm mock` by pid.

**Build and CSS:**
- **After a change to VirtualList, ListRow or row heights,** run `pnpm verify:engines --self-test` before CI.
- **Budgets now:**
  - Tizen main.js 428.1 of 500 KB;
  - settings.js 156.0 of 200;
  - ar.js 51.5 of 200;
  - workers: query 108.6, pair 107.0, backup 103.7, config 102.3, ingest 101.7, epg 79.7, telemetry 44.8, extras 32.7 (each of 150).
- **A new lazy file needs its line in `APP_LAZY`.** e2e can't import a module that imports CSS. Never set ms budgets from this PC.
- **CI scope:** a new package under `packages/` fails `test/ci-changes.test.ts` until listed. A `.github/` change runs every job. `packages/player/src/` and the data layer run the media job; an apps/tv-only change skips it. An `apps/web` change runs the web job.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create; wait about 30 s; make it private right after; wait about 20 s before the next git call. CI runs on pull requests only.
- **CI waits:**
  - one background watcher: `until gh pr checks N > file; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`;
  - wait about 20 s after `gh pr create` or a push, then check the checks show as pending.
  - CI has 9 checks. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`. Use `gh run rerun <run> --failed` once the whole run is done.
- **No branch protection on main.**

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; check free memory first (8.2 GB free this leg).
- **Smart App Control:** before every pnpm or node tool command, run `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Python:** `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then check `git diff --cached --name-only`. Use `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. In step 65, env names only: never a key value, even a fake one that looks real.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration and store submission needs his one-word OK. Step 65 creates no account and deploys nothing.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider.

## Open decisions and gates
- **The pairing screen as a lazy file:** left out of 61d (10.7 KB, the next lever). It isn't blocking. Omar can ask for it.
- **The store tickets** (PLAN-2 §9): their answers can change steps 72–76.
- **The beta route per store** (step 46, `docs/store/beta.md`): Omar's.
- **MP4 subtitles on the Samsung:** leave, hide, or demux. Not blocking.
- **The speed thresholds** (25 / 10 / 3 Mbit/s) are the relay's reading of Netflix's and YouTube's figures plus headroom for fixed-bitrate live channels. Omar can change them; they are constants in `speed-test.ts`, not config.
- **Later fixes without a step:**
  - a reference check of Lablo's server on the connection page (needs step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages can outlast the ladder (Samsung).

## Checks for Omar
1. **The connection speed (64b)** in `pnpm dev` with `pnpm mock` and the config stand-in (runbook config.md, "Trying it locally") naming `speedTest: {url: "http://127.0.0.1:<mock port>/speedtest/25000000", bytes: 25000000}`, opened with `?api=<its origin>`:
   - Settings › Check the connection: "Connection speed" under Internet says "Checking…", then "Measuring…" with a bar, then a speed and "Fast enough for 4K";
   - add `?kbps=1000` to the file's link and press "Check again": about 8 s of bar, then "Too slow for smooth video";
   - Back during the bar stops the download; in Arabic the words say الدقة الفائقة etc.
2. **The funnel (63a/63b)** in `pnpm dev` with a fresh profile, in the browser console:
   - on the language screen, `await __LABLO_TEST__.sendTelemetry()` answers `null`;
   - on the consent screen it answers a send;
   - after a source and a play, `funnel` `install`, `first_source`, `first_play` once each. The query: `psql "$DATABASE_URL" -f apps/web/sql/funnel.sql`.
3. **The extras worker (62b)**, in `pnpm dev` after onboarding with a guide: `__LABLO_TEST__.scanGuides('news').then(console.log)`.
4. **The alert host (62a)**, in `pnpm dev` on the live screen: the command in leg 177's progress row.
5. **The Chromium 68 build, ar.js and the speed line on the real TVs:** install today's main on the LG and the Samsung; open live, the guide, Settings (Check the connection with a LAN config naming the mock's file) and the player once; switch to Arabic. A leg does it when a TV answers by itself.
6. **Press these keys for 61d** (`pnpm dev` or a TV): `?locale=ar-SA` on a fresh profile; Settings › Language › العربية; relaunch.
7. **On the LG, after step 59:** the full 2 h soak under `live-outages-hls-404`, and once with both containers working.
8. **On the Samsung:** 39s7's inflow rule; step 21's 50 zaps and 2 h soak; step 58's Larger text and key icons.
9. **Audio Guidance** on an LG that offers it (part of step 86).
10. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. The Arabic texts need a native read, including 64b's speed words.
11. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec;
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - step 34's accounts and keys by 10 Dec (step 65 builds the adapters they plug into).
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS and privacy text for a paid app, the refund policy, the DMCA agent, and the store docs' placeholders. The privacy text must name funnel telemetry (step 86's list already does). The speed test sends nothing, but it downloads up to 25 MB per check: worth a line in the help text.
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
    - 66, CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs 177–180 relying on CI's engines job: one of the two should change;
    - 67, a new data worker needs its package export, the eslint entry-point allow-list, `WorkerName` and `workers.ts` (step 62b);
    - 68, a full e2e after a protocol sample change runs `pnpm build:tv` first (crypto-vectors reads `dist/`);
    - 69, Arabic catalog strings carry no Latin letters (resolution names in Arabic words; step 64b).
