# Lablo IPTV: relay leg 228 opening prompt (written by leg 227, 2026-12-01)

You are leg 228 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–226** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72a–72c. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 660 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 227 (this one): step 72d refined, built and merged** (PR #264 as `19122aa`; CI 9/9 on the first run). **Step 72 is done** (72a–72d; parent ticked). RELAY 72d's "Refined in leg 227", architecture.md "Built in step 72d", ADR-016 §E "Built in step 72d" and "Found in step 72d".
  - **`e2e/tv-clock.ts`** (`installTvClock`, `setHidden`): the TV's clock in a test. Main's through `page.clock`; the licence worker's through a wrapped `Worker` (an init script starts the licence worker from a blob module that moves its `Date`, then imports the real script; the offset in `sessionStorage`). Playwright's clock doesn't reach workers, and serving a worker's script through `page.route` + `fulfill` makes the worker's own requests fail (`net::ERR_FAILED`).
  - **`e2e/licence-time.spec.ts`** (en, ar; 10 tests): days 1, 41, 42 and 43 on the server's token and on the TV's own count (the card comes by itself at the trial's end: `over`, or `unchecked` for the own count); offline grace (day 10 holds after a restart; the card at the grace's end; "Check now" lifts it); the clock set back; the lock off and on by config, and the server's `exempt` lifting its own `locked`.
  - **`e2e/licence-voucher-api.spec.ts`** (`pnpm e2e:web`, en, ar): the TV locked by its own count (the check route aborted, `licence.first` moved back 43 days, the rule's `from` 60 days back), `pnpm licence voucher --kind lifetime --yes` on `lablo_e2e`, redeemed with the TV's own `tvId`/secret (its kept `licence.master`), then "Check now" gets the real server's lifetime token: the card goes, Settings › Licence says "Lifetime licence". Registered in `playwright.web.config.ts`'s `testMatch` and `playwright.config.ts`'s `testIgnore`.
  - **Fix found by the tests** (`apps/tv/src/licence/licence-schedule.ts`): the due time is on the TV's clock, so a clock set back while the app was hidden left a due run undone with no timer behind it (no more checks until a restart), and the chip added the days set back until the next run. Now the schedule compares the TV's clock with `performance.now()` at its 5-minute tick and when the app shows; a jump of more than `LICENCE_JUMP_MS` (60 s) either way runs the licence again; each run takes the clock as it is (`perfNow` option for tests).
  - **The stand-in's `at`** (`tools/engines/src/licence-stand-in.ts`): an answer can name the server's time it is signed at (a token from days ago, or a server agreeing with a TV clock set on).
  - **Known limit, documented, not fixed** (ADR-016 §E "Found in step 72d"; the Consequences line amended): a TV whose checks were never answered counts its own trial on its own clock, so a clock set back stretches it. A floor from the first start would keep a clock that was wrong forward on that day.
  - **Checks:** tests first (3 schedule unit tests and the set-back e2e failed on the old schedule). Full `pnpm test`: 12,023 passed. Lint, typecheck. `build:tv`: main.js **488.1 of 500 KB on Tizen (+0.2, 98%)**, webOS 472.5, licence.js 6.1, settings.js 186.4, ar.js 65.7. e2e: the new specs 10/10 and 2/2; `e2e:web` 43/43; 75 nearby specs (licence, licence-lock, alerts, auto-next, favourites, hijri, movie-resume, prayer-*, ramadan, refresh, reminders*, still-watching, storage-full, telemetry, parental*, live-preview-rest, config*) and text-fit 4/4 (its first run hit the XX:59 trap at 01:59; 4/4 after the hour). Mutation 20/20 (`artifacts/mutate72d.py`: 14 unit, 6 e2e; each kill a failing test).
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**
- **Next: step 73a** (the Lablo code: create). Refine it first.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (decisions 1, 2, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 73** (grep `^- \[ \] 73\. `: 73a, 73b, 73c); step 74's lines (purchase: 73a's "At the first purchase" depends on it); the last progress rows (legs 226, 227).
2. **PLAN-2 §6.2** (the Lablo code, linking and seats) and **ADR-016** §A (who the TV is, "Decided in step 72a"), §B/§C (the household, its key, the code), §F (the routes: `household`, `seat`, `seats`, `seat/remove`, "Built in step 71b2").
3. **The code 73a builds on:**
   - the server: `apps/web/src/server/licence.ts` (`createHousehold`/`household` route, `tokenFor`, seats; the sealed `label`), `@lablo/protocol`'s household schemas, `@lablo/crypto`'s `householdKeys`, `deriveHouseholdKey`, the seat label sealing, `readBackupCode` (the code's format);
   - the TV: `packages/data/src/licence-service.ts` (the worker, `kv` keys, `licenceKeys`), `backup-service.ts` (the backup's sealed fields: 73a seals the household key in it), `apps/tv/src/licence/` (the schedule, the chip), licence.js (`apps/tv/src/licence/screens/`: the page, the lock card, `LicenceScreens.tsx`), `lazy/licence-file.ts`;
   - the PIN: the parental PIN screens (Settings "behind the PIN": `apps/tv/src/settings/` parental, `e2e/parental-steps.ts`);
   - `apps/web/admin/` (`pnpm licence lookup --code`: support reads a household by its code).
4. **Memory:** iptv-e2e-tv-clock (new: the TV clock in e2e), iptv-ui-test-gotchas, iptv-web-backend-gotchas, iptv-crypto-gotchas, iptv-pairing-test-gotchas, iptv-data-layer-test-gotchas, iptv-tv-bundle-polyfills (**main.js 488.1, 98%**), iptv-store-build-test-copy (licence.js), mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap, iptv-ci-media-ffmpeg-apt, iptv-text-fit-check (XX:59).

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` is clean. `git -C "<wt>" log --oneline -3` shows this handover's commit, then `8855cfb` (RELAY tick 72d and 72), then `19122aa` (PR #264's merge). `origin/main` = `19122aa`; `origin/relay/iptv-20261101-214120` = `08bc5ec` (an ancestor), so the next push fast-forwards. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 73a: refine against the code first** (standard done) and write what changes into RELAY 73a. Points to settle:
   - **When the TV makes the household:** 73a says "at the first purchase (or from Licence › Your TVs)". Purchase is step 74, after 73, so 73a's trigger is the Licence page's "Your TVs" (licence.js) for now; 74 calls the same create at its first purchase. Decide whether a TV with no licence may make a household (the server's `household` route: check what it requires).
   - **"It shows the Lablo code once; after that, in Settings behind the PIN":** where the code shows (licence.js page), what "behind the PIN" means when no parental PIN is set (ask for one? show it?), and the words (en, ar).
   - **The key in `kv` and sealed in the backup:** which worker makes the household (the licence worker has the TV's keys; the backup worker seals), the backup envelope's new field (a profile/backup version bump, the restore path, `no-plaintext`), and a restore on a second TV (the code in the restored profile: 72a's note "the restored profile could carry the code, and the dead seat's id").
   - **Budget:** main.js is at 98% (488.1 KB). Put 73's screens in licence.js; main.js gets at most the host's calls. The pairing screen as a lazy file (10.7 KB) is the lever if 73b needs main-side pairing code.
   - **Data that crosses our server:** the seat's label is sealed on the TV (standard done's "no plaintext" test over every new row and object).
4. **Build:** tests first, then local checks (`pnpm test`, lint, typecheck, `build:tv` sizes, the e2e specs it touches plus a grep of `e2e/` for changed hook shapes or row counts, text-fit for every new screen and row at both text sizes, mutation with the hand list written first). Run text-fit away from XX:59.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Secrets scan of `19122aa..HEAD`. Make the repo public, wait ~30 s, push, `gh pr create`, wait ~25 s.
   - Wait in foreground loops of at most 540 s (`end=$((SECONDS+540)); while …; timeout 45 tail -f /dev/null; done`).
   - Green: `gh pr merge N --merge`, then private at once. Red: private first, then read the log. A known flake gets a rerun (public again); a real failure gets a fix.
   - Then `git fetch`, `git merge --ff-only origin/main`, tick 73a, add the row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit, on `8855cfb`, on `19122aa` (= origin/main). Both are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds the e2e rows (a fresh one each `e2e:web` run).
- **The relay run:** session 227 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 227's `build:web`), `apps/web/src/generated/prisma`, `dist/` (leg 227's `build:tv`), `.cache/*`;
  - in `artifacts/`: `mutate72d.py` (20 mutants; imports `mutate63a.py`'s runner), `mutate72d-unit.log`, `mutate72d-e2e.log`, `test72d.log`, `lint72d.log`, `typecheck72d.log`, `buildtv72d.log`, `buildweb72d.log`, `e2e72d-time.log`, `e2e72d-oldschedule.log` (the set-back e2e failing on the old schedule), `e2e72d-voucher.log`, `e2e72d-web.log`, `e2e72d-near1..3.log`, `e2e72d-textfit.log`;
  - screenshots `artifacts/screenshots/licence-time-{en,ar}-{day42,day43}.png`.
- **Docker:** `lablo-web-postgres-1` is up; nothing else is running.

## Verified vs not
- **Verified (leg 227):** CI on PR #264 (9/9). Locally: the full unit suite, lint, typecheck, `build:tv`, the new specs, `e2e:web` 43/43, 75 nearby specs, text-fit 4/4, mutation 20/20.
- **Not verified:**
  - the full `pnpm e2e` locally (CI ran it);
  - the clock-jump watch on a real TV (a TV's `performance.now()` through standby; the webOS/Tizen lifecycle around a clock change in the TV's settings);
  - the voucher redeemed from the TV itself (74a builds the entry; the e2e redeems from the test);
  - earlier legs' lists: the card on a TV or in the Chromium 68 walk; the webOS Back from the card; "Watch" from My teams under the lock; the native read of the Arabic strings; Paymentwall's real pingbacks and Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel; 69h and the Samsung halves of 66g, 67e, 68g and 69g on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **`page.clock` moves main only; a worker keeps the real `Date`.** For logic in a worker, use `installTvClock` (e2e/tv-clock.ts) and prove the move reached the worker (the licence view's `ahead` near 0 with main moved).
- **A worker script served through `page.route` + `route.fulfill` (even unchanged) fails every request that worker then makes** (`net::ERR_FAILED`). Wrap `Worker` in an init script with a blob module instead.
- **`setSystemTime` moves `Date`, not `performance.now()`;** Playwright's fake `performance.now()` carries on across a reload.
- **Unit tests of clock jumps:** manual timers must fire on the running time (`perf`), `jump` moving the TV's clock alone (licence-schedule.test.ts's `manualTimers`).
- **The own trial is `max(first, lockFrom) + trialDays`:** moving `licence.first` back needs the rule's `from` further back.
- **The XX:59 trap hit text-fit again** (the guide step's alert takes the OK): never judge a text-fit run, or a mutant, at :59.

**Leg 226, still true:**
- A computed that reads two signals sees the moment between two writes: write such pairs in one `batch`.
- The navigator tells its listeners inside its own batch: defer a listener's push/pop by a microtask.
- The default e2e never requests an Xtream `.ts` stream: to prove "never on top", record the focus path with `page.addInitScript`, and first show the recorder catches the positive case.
- The e2e config server's telemetry posts are shared by a file's tests: read from the index the test started at.
- A mutant deleting an `if` before an `else if` is a syntax "kill": use `false`.
- licence.js's screens: `LicenceFile` gives `page`, `lock`, `Screen`, `screens` (`licence`, `licence-lock`, `licence-exit`). A feature screen added to the live navigator later must join `covered` in `main.tsx`'s lock trigger.

**Leg 225 and earlier, still true:**
- `live.clock` lags by up to a minute: count days on `Date.now()` at paint. A lazy file's loading screen paints the screen under it: keep the screen's own object. The header's meta slot in Arabic with Larger text is about 290 px. A conditional Settings row goes last (`SETTINGS_SHOWN`).
- Grep all of `e2e/` (including the `e2e:web` specs) for a changed test-hook shape or row count.
- The licence stand-in: set `config.licence.next`, reset it to `null` after (`afterEach`).
- Pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
- `config/config.json` is `JSON.stringify(doc, null, 2) + "\n"`; `parseArgs` refuses `--opt -value`; canonical `bytes32`/`bytes16` test ids.
- `vitest -c vitest.web.config.ts` runs only `*.web.test.ts`; a root `package.json` change runs all 9 CI jobs.
- `requiredEnv` for a store's env; `timingSafeEqual` on equal byte lengths; mutation logs are Python reprs (`ast.literal_eval`); `${date}::timestamp(3)` in raw SQL; `COLLATE "C"`.
- A new settings screen joins `SETTINGS_SCREENS`; `backup-api.spec.ts` and `licence-voucher-api.spec.ts` run only under `pnpm e2e:web` (it needs a fresh `pnpm build:web` when server code changed).
- Write, Edit and Bash decode backslash-u escapes and `\0`: build such characters with `String.fromCharCode` or `chr(92)` in a script written with the Write tool. Inside Python heredocs, a `'` in a TS single-quoted string breaks it (use `’`).
- Arabic catalog strings have no Latin letters. No team, league or broadcaster names.
- Run vitest from the repo root.
- Main-safe code at Chromium 68: no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled` or `hasOwn`, and no CSS `min()`/`max()` in main.js. Probe new TV files for core-js injections.
- The mutation runner: `check` first, no source edits or other tests until `DONE`.

**CI and GitHub:**
- The repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, and wait ~30 s. Make it private right after, and wait ~20 s before the next git call.
- Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes, so split e2e batches.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`; Python with `newline=""` and `python -X utf8`; no `jq` (use `gh --jq`); wait with `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree; use `git -C "<wt>"` and absolute paths.
- Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- Keep the repo publish-safe: no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red; a red from the CI environment is a needs-you.
- Production: nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write (including `pnpm licence … --yes` against production) needs Omar's one-word OK. A local dev migration is test-only.
- CLAUDE.md edits need Omar's direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 227's calls (72d; reversible until step 34; RELAY 72d's "Refined in leg 227"):**
  - the clock-jump watch: any move of more than a minute either way runs the licence again (a check request);
  - the own-count limit left open (documented in ADR-016 §E): a never-answered TV can stretch its own trial by setting its clock back;
  - no server-side test policy seam: the real server's lock isn't e2e'd (its day maths is `licence.web.test.ts`'s); the voucher e2e locks the TV by its own count.
- **Leg 226's calls (72c), leg 225's (72b), leg 224's (72a), and earlier legs' calls** stand as written in RELAY.
- **For Omar (not blocking):**
  - **The never-online TV:** a TV that never reaches our server never gets a config, so no rule locks it. 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 98% (488.1 KB):** the pairing screen as a lazy file (10.7 KB) is the next lever, before 73's or 74's main-side code.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?", and to the LG ticket the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **72d (no new screen):** watch the licence over time: `pnpm exec playwright test e2e/licence-time.spec.ts --headed --workers=1` (days 41/42 counting down, the card coming at the trial's end, the grace, the clock set back). Screenshots: `artifacts/screenshots/licence-time-*.png`.
3. **72c, press these keys** (leg 226's list): `pnpm exec playwright test e2e/licence-lock.spec.ts --headed`, or by hand on a locking config: the card on Buy; GREEN/BLUE/Guide open nothing; Buy opens the Licence page; RIGHT ×3 to Settings; Back on the card gives "Exit Lablo?"; "Check now" lifts it when the licence is back; Arabic with LEFT.
4. **The never-online TV:** answer 1 or 2. **Jerusalem:** 1, 2 or 3. **Prayer alerts under the lock:** 1 or 2.
5. **72b, press these keys** (leg 225's list: the chip, the row, the page).
6. **72a (no UI):** ADR-016 §A "Decided in step 72a" and §E "Built in step 72a"; 72d's known limit in §E "Found in step 72d".
7. **71d / 71c2 / 71c1 (no UI):** `docs/runbooks/licence.md`; web.md "Paymentwall's pingback" and "The licence routes", "By hand".
8. **69h, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (row 7), as in leg 224's list.
9. **Native read (Arabic):** 72c's four strings (`lock.*` in `apps/tv/src/i18n/ar.ts`); 72b's chip «تبقّى 12 يومًا» and the page's 17 strings; 69h's 14 strings, 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, and earlier lists.
10. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
11. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); the licence worker, the chip, licence.js's page and the lock card on both TVs (webOS Back leaves from the card); the clock-jump watch after a clock change in the TV's settings.
12. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - Paymentwall's pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3, and the product ids;
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key** (runbook config.md "The licence block");
    - he puts the values in Vercel and a gitignored `.env` himself.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, and the licence's per-TV id (from the device ID after "Allow", else a random id) and its consent wording;
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-nine CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidate 80 (leg 225):** before a PR, grep all of `e2e/` (including the `e2e:web` specs) for what the change touches (a test-hook shape, a row count), because a full local `pnpm e2e` isn't run.
  - **Candidate 81 (leg 226):** in a test that asserts something never happens (no request, no screen), first prove the recorder catches it when it does happen; a filter that matches nothing passes for the wrong reason.
  - **Candidate 82 (leg 227):** a test that pins time must move every clock the code under test reads (main and its workers), and show the move reached each one; a schedule due on the wall clock needs a check against the running time where the app can be hidden.
