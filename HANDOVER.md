# Lablo IPTV: relay leg 227 opening prompt (written by leg 226, 2026-12-01)

You are leg 227 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–225** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72a, 72b. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 655 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 226 (this one): step 72c refined, built and merged** (PR #263 as `1a6d760`; CI 9/9 on the first run). RELAY 72c's "Refined in leg 226" has the calls; architecture.md and ADR-016 §E have "Built in step 72c".
  - **The lock card** (licence.js: `apps/tv/src/licence/screens/lock-card.ts`, `LockCard.tsx`, `LicenceScreens.tsx`): a screen on the live navigator (`licence-lock`) right above the live list. It shows "Lablo is locked", why (`over`: the trial or pass ended; `unchecked`: not checked for too long) and "Settings, Check the connection, Help and your backup stay open." Its buttons are Buy · I already have a licence · Check now · Settings. It opens on Buy, or on Check now when `unchecked`.
    - Buy and "I already have a licence" open the Licence page until 74a and 73b build their screens.
    - "Check now" is one check shared with the page (`createLicenceCheck` in `licence-page.ts`).
    - Settings opens the whole Settings screen over the card; Back returns to the card.
    - Back on the card is the platform's root Back: licence.js's own "Exit Lablo?" (`licence-exit`) over the card on Tizen and in the browser; on webOS it leaves.
  - **main's trigger** (`apps/tv/src/licence/licence-lock.ts`, `createLicenceLock`, main.js):
    - Turning locked stops the player and the preview.
    - Whenever the live list or a covered screen is on top (the guide with its details and menu, movies, series, their details, search, Home with its details, the player with its tracks and favourites menus, settings.js's screens over the player), it closes the screens down to the live list and shows the card. It looks one microtask after each navigation.
    - Unlocked: the card closes when it is on top, or when Back reaches it.
  - **At start:** `LicenceSchedule.locked` is the view's reason, or before the first answer the hint `localStorage` `lablo.licence.locked` (the last answer's reason, removed when not locked). So the card shows from the first paint, and the channel watched last doesn't play.
  - **Under the lock:** alerts wait (`alerts` `blocked`), "Watch" from Settings › My teams shows the card, and the preview and resume refuse. Refreshes, the backup and telemetry go on.
  - **The funnel:** `trial_start` and `locked` (`FUNNEL_STEPS` in `packages/protocol/src/telemetry-buckets.ts`, `apps/web/sql/funnel.sql`, `licenceStep` in `usage-events.ts`); each is the step and its time only.
  - **Fix found by the e2e (a 72a bug):** `config-schedule.ts` set `last` before `policy`. main's licence policy computed reads both, so each start ran the licence worker once with no policy (`exempt` for a moment). Both now go in one `batch`, with a test first.
  - **Checks:** tests first. Full `pnpm test`: 12,015 passed. Lint and typecheck pass. `build:tv`: main.js **487.9 of 500 KB on Tizen (+2.0, 98%)**, webOS 472.3, licence.js 6.1, settings.js 186.4, ar.js 65.7. No new core-js modules (per-file probe). e2e: `e2e/licence-lock.spec.ts` 7/7 (en, ar; per store and country in English), `licence.spec.ts` 2/2, text-fit 4/4, 42 nearby specs, `funnel.web.test.ts` 3/3. Mutation 78/78 (`artifacts/mutate72c.py`: 65 unit, 13 e2e; each kill a failing test).
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**
- **Next: step 72d** (tests over time). Refine it first.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (decisions 1 and 3); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 72** (grep `^- \[ \] 72\. `): 72a's "From 71b1" and "Refined in leg 224", 72b's and 72c's "Refined in leg …" blocks, **72d**; the last progress rows (legs 225, 226).
2. **ADR-016** §C (the rules, the late switch-on), §D (the server's state order, "Built in step 71b1"), §E (the clock, the grace, "Built in step 72a/72b/72c"), §F (redeem, vouchers, "Built in step 71d").
3. **The code 72d tests:**
   - `packages/data/src/licence-state.ts` (the state from a token, the floor, `graceDays`, `trialEndsAt`);
   - `licence-service.ts`;
   - `apps/tv/src/licence/licence-schedule.ts` (`changesAt`, the hint) and `licence-lock.ts`;
   - `tools/engines/src/licence-stand-in.ts` (`next`, `holdMs`, `lockingLicence(days, from, graceDays)`);
   - `e2e/licence.spec.ts`, `e2e/licence-lock.spec.ts`;
   - for a real server: `e2e/backup-api.spec.ts` (the `e2e:web` pattern with `next start`, `sql()` on `lablo_e2e`);
   - `apps/web/src/server/licence.ts` (`redeem`, vouchers, the policy the server reads);
   - `apps/web/admin/` (`pnpm licence voucher`).
4. **Memory:** iptv-ui-test-gotchas (leg 226: batch two signals a computed reads; the screen recorder; shared telemetry posts), mutation-script-windows (leg 226: a deleted `if` before `else if`), iptv-web-backend-gotchas, iptv-data-layer-test-gotchas, iptv-tv-bundle-polyfills (**main.js 487.9, 98%**), iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap, iptv-ci-media-ffmpeg-apt.

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` is clean. `git -C "<wt>" log --oneline -3` shows this handover's commit, then `4de2de4` (RELAY tick 72c), then `1a6d760` (PR #263's merge). `origin/main` = `1a6d760`; `origin/relay/iptv-20261101-214120` = `23e37aa` (an ancestor), so the next push fast-forwards. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 72d: refine against the code first** (standard done) and write what changes into RELAY 72d. Points to settle:
   - **"The clock pinned on days 1, 41, 42 and 43":** Playwright's `page.clock` moves main's clock only, not the licence worker's (it has its own `Date`), and the worker's floor never takes the TV's clock. Options:
     - drive the days from the token, through the stand-in's `trialEnds`/`holdMs`;
     - or run a real server in `e2e:web`, and move the `Trial` row's `firstSeen` and `lockFrom` with `sql()` (72a's "From 71b1"); the server's policy must then be one the test server reads (refused on Vercel).
     - Decide which runs where. Without a token the TV counts its own trial from `licence.first`, and only a worker-side clock could move it.
   - **Offline grace:** a token past `expiresAt` holds `graceDays` more. 72c's `unchecked` e2e covers grace 0 only.
   - **The clock set back:** main's `page.clock` set back must not add days (`ahead` in the view, the floor in the worker).
   - **Unlock by voucher:** the TV has no voucher entry until 74a. Either redeem through the route from the test with the TV's own `tvId`/`secret` (as `backup-api.spec.ts` derives them), or the stand-in. Then a check lifts the card.
   - **The lock off by config:** a rule for another country or platform gives `exempt` (72c's English e2e covers the no-token case). Add the token case (a server answering `exempt`), and the switch-off while locked (the card goes).
   - **In en and ar**; text-fit only if a new screen shows (none expected).
4. **Build:** tests first, then local checks (`pnpm test`, lint, typecheck, `build:tv` sizes if TV code changes, the e2e specs it touches plus a grep of e2e/ for assumptions it changes, mutation with the hand list written first).
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Secrets scan of `1a6d760..HEAD`. Make the repo public, wait ~30 s, push, `gh pr create`, wait ~25 s.
   - Wait in foreground loops of at most 540 s (this leg's background watcher was reaped for memory).
   - Green: `gh pr merge N --merge`, then private at once. Red: private first, then read the log. A known flake gets a rerun (public again); a real failure gets a fix.
   - Then `git fetch`, `git merge --ff-only origin/main`, tick 72d, add the row, commit. 72 is then done: tick its parent line too.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit, on `4de2de4`, on `1a6d760` (= origin/main). Both are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds the e2e rows.
- **The relay run:** session 226 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 224's build), `apps/web/src/generated/prisma`, `dist/` (leg 226's `build:tv`), `.cache/*`;
  - in `artifacts/`: `mutate72c.py` (78 mutants; it imports `mutate63a.py`'s runner), `mutate72c-unit.log`, `mutate72c-e2e.log`, `test72c.log`, `lint72c.log`, `buildtv72c.log`, `e2e72c-lock.log`, `e2e72c-textfit.log`, `e2e72c-near.log`;
  - screenshots `artifacts/screenshots/licence-lock-{en,ar}-{over,exit,unchecked}.png`, and `text-fit/*-licence-lock*.png`.
- **Docker:** `lablo-web-postgres-1` is up; nothing else is running.

## Verified vs not
- **Verified (leg 226):** CI on PR #263 (9/9). Locally: the full unit suite, lint, typecheck, `build:tv`, the per-file polyfill probe, `licence-lock.spec.ts` 7/7, `licence.spec.ts`, text-fit 4/4, 42 nearby specs, the funnel's web test, and mutation 78/78. The card was looked at in screenshots in en and ar, and with Larger text.
- **Not verified:**
  - the full `pnpm e2e` locally (CI ran it);
  - the card on a TV or in the Chromium 68 harness walk (licence.js isn't in the walk);
  - the webOS Back (it leaves at once: unit-tested only);
  - "Watch" from My teams under the lock (the guard is unit-reachable only; the trigger's net covers it);
  - the native read of the new Arabic strings.
- **Earlier legs' lists still stand:** Paymentwall's real pingbacks and Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel; 69h and the Samsung halves of 66g, 67e, 68g and 69g on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the native reads; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **A computed that reads two signals sees the moment between two writes.** `config-schedule.ts` wrote `last`, then `policy`; main's licence policy (`config.last === null ? undefined : config.policy.licence`) saw the new answer with the default policy. Write such pairs in one `batch` from `@preact/signals`.
- **The navigator tells its listeners inside its own batch:** a listener that pushes or pops makes nested notifications. `licence-lock.ts` defers its look by a microtask (no frame shows in between).
- **The default e2e never requests an Xtream `.ts` stream** (Chromium for Testing refuses TS before any request), so a `page.on('request')` filter proved nothing. To prove "never on top", record the focus path with `page.addInitScript` polling `__LABLO_TEST__.focusPath()` every 5 ms, and first check that the recorder catches the positive case (the player).
- **The e2e config server's telemetry posts are shared by a file's tests** in one worker: read from the index the test started at.
- **A mutant that deletes an `if` before an `else if` breaks the syntax** and reads "killed" (Transform failed). Replace the condition with `false` instead, and parse each kill for "Transform failed".
- **The background CI watcher was reaped for memory** while the leg was idle. Bounded foreground loops (`end=$((SECONDS+540)); while …; timeout 45 tail -f /dev/null; done`) worked.
- **licence.js's screens:** `LicenceFile` gives `page`, `lock`, `Screen` (`LicenceScreens`: the page, or the card with its exit dialog) and `screens` (`licence`, `licence-lock`, `licence-exit`). LiveApp paints `<licensing.Screen file={licensing} …/>`. The card keeps its screen object (`lock.screen`), so its buttons draw under "Exit Lablo?".
- **New covered screens:** a feature screen added to the live navigator later must join `covered` in `main.tsx`'s lock trigger, or the lock won't cover it.

**Leg 225, still true:**
- `live.clock` lags by up to a minute: count days on `Date.now()` at paint.
- A lazy file's loading screen paints the screen under it in its quiet phase: keep the screen's own object.
- The header's meta slot in Arabic with Larger text is about 290 px.
- A conditional Settings row goes last (`SETTINGS_SHOWN`).
- Grep all of `e2e/` (including the `e2e:web` specs) for a changed test-hook shape.
- The licence stand-in: set `config.licence.next`, reset it to `null` after.

**Legs 217–224, still true:**
- Pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
- `config/config.json` is `JSON.stringify(doc, null, 2) + "\n"`; `parseArgs` refuses `--opt -value`; use canonical `bytes32`/`bytes16` test ids.
- `vitest -c vitest.web.config.ts` runs only `*.web.test.ts`; a root `package.json` change runs all 9 CI jobs.
- `requiredEnv` for a store's env; `timingSafeEqual` on equal byte lengths.
- Mutation logs are Python reprs (`ast.literal_eval`).
- `${date}::timestamp(3)` in raw SQL; `COLLATE "C"`.
- A new settings screen joins `SETTINGS_SCREENS`; `backup-api.spec.ts` runs only under `pnpm e2e:web`.

**Older, still true:**
- Write, Edit and Bash decode backslash-u escapes and `\0`: build such characters with `String.fromCharCode` or `chr(92)` in a script written with the Write tool. Patch scripts go through the Write tool; inside Python heredocs, a `'` in a TS single-quoted string breaks it (use `’`).
- Arabic catalog strings have no Latin letters. No team, league or broadcaster names.
- Run vitest from the repo root.
- Main-safe code at Chromium 68: no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled` or `hasOwn`, and no CSS `min()`/`max()` in main.js. Probe new TV files for core-js injections.
- The mutation runner: `check` first, no source edits or other tests until `DONE`.

**CI and GitHub:**
- The repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, and wait ~30 s. Make it private right after, and wait ~20 s before the next git call.
- Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e.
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
- **Leg 226's calls (72c; reversible until step 34; RELAY 72c's "Refined in leg 226"):**
  - the card as a screen on the live navigator, with Settings over it (not a root of its own like the config gate);
  - **the whole Settings screen open under the lock** (decision 1 says "Settings"; PLAN-2: "so users can still reach their data"), so Reminders, My teams and Prayer times can be set;
  - **alerts wait under the lock, the prayer alerts included** ("All features … out of reach after the lock"). Omar may want prayer alerts kept;
  - Buy and "I already have a licence" open the Licence page until 74a/73b;
  - "Check now" on the card in both cases;
  - Back on Tizen gives "Exit Lablo?" over the card;
  - refreshes, the backup and telemetry go on under the lock;
  - the funnel step names `trial_start` and `locked`.
- **Leg 225's calls (72b), leg 224's (72a), and earlier legs' calls** stand as written in RELAY.
- **For Omar (not blocking):**
  - **The never-online TV:** a TV that never reaches our server never gets a config, so no rule locks it. 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 98% (487.9 KB):** the pairing screen as a lazy file (10.7 KB) is the next lever, before 73's or 74's main-side code.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?", and to the LG ticket the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **72c, press these keys.** Simplest: `pnpm exec playwright test e2e/licence-lock.spec.ts --headed`. By hand on a locking config with the server answering locked:
   - The live screen shows "Lablo is locked", the reason, what stays open and four buttons, on Buy.
   - GREEN, BLUE and the Guide key open nothing.
   - OK on Buy opens the Licence page ("Lablo is locked"); Back returns to the card.
   - RIGHT ×3 to Settings, then OK: Settings opens, "Licence" last. "Check the connection" opens; Back twice returns to the card.
   - Back on the card shows "Exit Lablo?"; Stay keeps the card.
   - "Check now" shows "Checking…", then a line. When the licence is back, the card goes.
   - Arabic: `?locale=ar-SA`, LEFT instead of RIGHT.
   - Screenshots: `artifacts/screenshots/licence-lock-*.png`.
3. **The never-online TV:** answer 1 or 2. **Jerusalem:** 1, 2 or 3. **Prayer alerts under the lock:** 1 or 2.
4. **72b, press these keys** (leg 225's list: the chip, the row, the page).
5. **72a (no UI):** ADR-016 §A "Decided in step 72a" and §E "Built in step 72a".
6. **71d / 71c2 / 71c1 (no UI):** `docs/runbooks/licence.md`; web.md "Paymentwall's pingback" and "The licence routes", "By hand".
7. **69h, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (row 7), as in leg 224's list.
8. **Native read (Arabic):**
   - 72c's four strings (`lock.*` in `apps/tv/src/i18n/ar.ts`);
   - 72b's chip «تبقّى 12 يومًا» and the page's 17 strings;
   - 69h's 14 strings, 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, and earlier lists.
9. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
10. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); the licence worker, the chip, licence.js's page and the lock card on both TVs (webOS Back leaves from the card).
11. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
  - the privacy text must name: funnel telemetry (now with the trial's start and the lock), the chosen city, and the licence's per-TV id (from the device ID after "Allow", else a random id) and its consent wording;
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
