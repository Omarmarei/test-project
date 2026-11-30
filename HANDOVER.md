# Lablo IPTV: relay leg 225 opening prompt (written by leg 224, 2026-11-30)

You are leg 225 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–223** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 640 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 224 (this one): step 72a refined, built and merged** (PR #261 as `cecfce7`; 8/9 on the first run, the known `search-throttled` flake, 9/9 after `rerun --failed`).
  - **The `licenceKey` decision** (ADR-016 §A "Decided in step 72a"; reversible until step 34): after "Allow" the licence's master is the device ID's backup master; otherwise a random 32-byte seed the backup never carries; chosen once per install (`kv` `licence.master`). Why: a restore by code gives the restoring TV the first TV's "Not now" and its code, so all TVs typing one code would be one TV to the server (one seat for any number of TVs). Cost: a "Not now" TV starts a new trial after a wipe even with its backup code typed, and must join its household again (step 73 can carry the Lablo code and the old seat id in the restored profile).
  - **Built** (architecture.md "Built in step 72a"; ADR-016 §E "Built in step 72a"):
    - `packages/data/src/licence-service.ts`: the key; `POST /v1/licence/check` with exactly `{tvId, secret, platform, appVersion}` (hand-written body), 10 s, 4 KB; the token verified against the config's `tokenKeys` and this TV's `tvIdHash`, kept in `kv` `licence.token`; an older token refused; the cached state first (`cached` event); failures `network`, `timeout`, `status`, `rate`, `refused`, `too-large`, `bad-token`, `storage`; no policy → `exempt`, no check, no key chosen.
    - `licence-state.ts` (pure): `licenceStatus` → `{state: trial|licensed|locked|exempt, ends, reason: over|unchecked, seats, now, changesAt}`; a token holds to `expiresAt + graceDays`; past it (or no token) the TV's own rule; the clock `licence.clock {floor, counted}`: floor = largest `serverNow` + main's running-time count since, never the TV's own clock; now = max(TV clock, floor); `licence.first` = the first run's trusted time.
    - `licence.worker.ts` (106.0 of 150 KB), `DataEngine.checkLicence(request, onCached)`, `createLicenceClient`; `@lablo/protocol/licence` subpath (exports + eslint allow-list); `backup-master.ts` (the backup's master record out of `BackupService`, re-exported).
    - `ConfigPolicy.licence` = `{lockFrom, trialDays, graceDays, tokenKeys}` or null (the config worker computes it with `licenceRuleFor`).
    - `apps/tv/src/licence/licence-schedule.ts`: `createLicenceSchedule` (first run once the live screen painted and `config.last` is non-null; 12 h; 30 min after a failure/dead worker; at `changesAt` (≥ 1 s); on a licence-policy change; hidden → on `visible`); `runningClock` (`performance.now()`, kept in `localStorage` `lablo.licence.counted` every 5 min and on hidden); `licence.view` = `{state, ends, reason, seats}` or null; `licenceViewOf(result)`.
    - `main.tsx`: `const licence = createLicenceSchedule(…)` after the config schedule; `licence.start()` in `showLive` after `telemetry.start()` (not stopped by the gate); the walk's `backupIdle` includes `licence.idle()`; test hook `licence()` and `checkLicence()` (also in `env.d.ts` and `e2e/lablo-test.d.ts`).
    - `config/config.json` (re-signed with `pnpm sign-config sign --dev`): a `licence` block with no rule (lock off), 42 days, 7 days' grace, `tokenKeys` = the dev licence key `c_8rcVjpCzxLV6y0PHmZI1R60164-8En0aNTuXXuiV4`. Step 34 replaces it (runbook config.md "The licence block").
  - **Checks:** tests first; full `pnpm test` 11,821 passed (+1 fixed: the config worker bundle test's policy needs `licence: null`; +5 gap tests); `pnpm lint`, `pnpm typecheck`; `build:tv`: **main.js 483.5 of 500 KB on Tizen (+3.1, 97%)**, webOS 468.0; `build:web`; full `pnpm e2e:web` 41/41 (backup-api's TV now asserts its checks against the real route, en and ar); mutation 91/91 (`artifacts/mutate72a.py`: 80 unit + 2 e2e killed first, 9 gaps closed by tests), every kill a failing test (checked with `ast`).
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**
- **Next: step 72b** (the countdown chip and the Settings row "Licence" opening a lazy `licence.js`). Refine it first.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions"; the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 72** (grep `^- \[ \] 72\. `): its "Refine first against" list, **72a's "Refined in leg 224"** block (what 72b reads), **72b**, 72c and 72d; the last progress rows (legs 223, 224).
2. **ADR-016** §A "Decided in step 72a", §C, §D, §E with "Built in step 72a".
3. **The code 72b builds on:** `apps/tv/src/licence/licence-schedule.ts` (`licence.view`), `main.tsx` (where `licence` is made; the live header), `packages/data/src/licence-state.ts` (`ends`, `reason`), the live header's chip code (grep the clock/Hijri date beside the clock: `shownHijri`, `LiveApp`), `apps/tv/src/settings/settings-items.ts` and `SETTINGS_SCREENS`, the lazy-file pattern (`APP_LAZY`, `createLazyFile`, `cities.js`/`settings.js`/`ar.js` in `tools/build`), the i18n catalogs and their plural rules (grep `plural` in `apps/tv/src/i18n`).
4. **Memory:** iptv-tv-bundle-polyfills (**main.js is at 97%**: the pairing screen as a lazy file, 10.7 KB, is the known lever), iptv-store-build-test-copy (one line per lazy file, one loading-screen id per lazy file), iptv-ui-test-gotchas (a new settings screen joins `SETTINGS_SCREENS`), iptv-text-fit-check (every new row and screen, both text sizes), iptv-player-settings-rows, iptv-i18n-on-demand, write-tool-raw-unicode-escapes, use-write-tool-for-doc-batches, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` clean; `git -C "<wt>" log --oneline -3` shows this handover's commit, `ea217a8` (RELAY tick 72a), `cecfce7` (PR #261's merge). `origin/main` = `cecfce7`; `origin/relay/iptv-20261101-214120` = `f0f7ac2` (an ancestor), so the next push fast-forwards. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 72b: refine against the code first** (standard done) and write what changes into RELAY 72b. Points to settle:
   - **main.js budget (483.5 of 500):** the chip in main must be tiny; consider moving the pairing screen to a lazy file first if the chip and its strings don't fit (measure with `build:tv`).
   - **The chip** reads `licence.view` (`state === 'trial'`, `ends`) and counts days on the live clock; "from day 1, while the lock is on for this store": the view is `trial` only where a rule locks (else `exempt`); plurals in en and ar (Arabic numbers/plural forms as the catalogs do them).
   - **The Settings row "Licence"** opens `licence.js` (new lazy file, ≤ 200 KB; one loading-screen id); what the page shows in 72b (state, days left, seats) vs 72c/73 (lock card, Lablo code, seats list).
   - **e2e in en and ar** need a locking policy the server reads (72d adds it for its tests; 72b may need a stand-in: the TV e2e's config stand-in can serve a config with a `licence` block, and `e2e/config-server.ts` would need a `/v1/licence/check` answer signed with the dev licence key), the text-fit check for the row and the page, a "press these keys" list.
4. **Build** tests first; local checks (`pnpm test`, lint, typecheck, `build:tv` sizes, e2e en/ar, text-fit, mutation with the hand list first).
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race): secrets scan of `cecfce7..HEAD`; public, wait ~30 s, push, `gh pr create`; wait ~25 s, one background watcher; green → `gh pr merge N --merge`, private at once; red → private first, read the log, known flake → rerun (public again), real → fix. Then `git fetch`, `git merge --ff-only origin/main`, tick 72b, the row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `ea217a8` on `cecfce7` (= origin/main). Both unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` has leg 224's e2e rows.
- **The relay run:** session 224 of cap 400.
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 224's `build:web`, with the new config), `apps/web/src/generated/prisma`, `dist/` (leg 224's `build:tv`), `.cache/*`; `artifacts/`: leg 224's `mutate72a.py` (91 mutants), `mutate72a-unit.log`, `mutate72a-rerun.log`, `mutate72a-e2e.log`, `test72a.log`, `lint72a.log`, `typecheck72a.log`, `buildtv72a.log`, `buildweb72a.log`, `e2eweb72a.log`, `e2eweb72a-all.log`; older runners (`mutate63a.py` is the base).
- **Docker:** `lablo-web-postgres-1` up; nothing else runs.

## Verified vs not
- **Verified (leg 224):** CI 9/9 on PR #261 (after one flake rerun); locally the full unit suite, lint, typecheck, both builds, full `e2e:web` 41/41, mutation 91/91; the bundled licence worker in a Chromium 68 realm (budget, seed path, the real scrypt giving the shared licence vector's `tvId`); the TV's checks against the real route carry exactly the four fields and the database rows hold no device ID, `tvId` or secret.
- **Not verified:** `pnpm e2e` (the TV suite) locally (CI's verify e2e jobs passed it); the licence worker on a real TV or the Chromium 68 harness walk (a realm test only); any locking policy end to end (none exists yet: 72b/72d); the `localStorage` count on webOS/Tizen across app restarts and updates.
- **Earlier legs' lists still stand:** Paymentwall's real pingbacks and Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel; 69h and the Samsung halves of 66g, 67e, 68g, 69g on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the native reads; the CLI against a real Neon database.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **A test that reads a constant can't catch that constant's mutant:** pin timeouts, caps, intervals and storage keys by value (9 survivors here were exactly that, plus the no-policy `cached` event, a corrupt kept key and the answer-size boundary).
- **The bundled dev config now has a `licence` block:** a server test with another `LABLO_LICENCE_KEY` and the bundled file is refused (tokenKeys lists only the dev key); `config/config.json` must be `JSON.stringify(doc, null, 2) + "\n"` (sign-config's committed test); `pnpm sign-config sign --dev` re-dates it (180 days).
- **A new `ConfigPolicy` field** reaches every literal policy in tests (`config-service.test.ts`, `test/config-worker-bundle.test.ts` twice).
- **The TV e2e config stand-in** (`tools/engines/src/config.ts` `harnessConfigDoc`) has no `licence` block, so `pnpm e2e` sends no licence checks; `e2e:web`'s `tv` project reaches the real route through the front (`backupCalls` filters by path).
- **Licence worker kv keys:** `licence.master`, `licence.token`, `licence.clock`, `licence.first`; the backup's `backup.master` is only read (never written) by the licence worker.
- **Bundled-worker realm tests:** the shared vectors' masters are hex; `kv` records hold base64url.
- **`search-throttled`** failed once on CI (known flake): `rerun --failed` passed.

**Legs 217–223, still true:** `parseArgs` refuses `--opt -value` (join as `--opt=value`); canonical `bytes32`/`bytes16` test ids; `vitest -c vitest.web.config.ts` runs only `*.web.test.ts`; pin a CLI's whole result; a root `package.json` change runs all 9 CI jobs; `useVoucher` reads the kind first; no `npg_` in made-up passwords; tsx runs a CLI over the generated Prisma client; `requiredEnv` for a store's env; a non-TV route passes `{}` to `licenceRoute`; `timingSafeEqual` on equal byte lengths; a new `LicenceDeps` field reaches all four licence test files' `deps()`; reset per-process setups on `globalThis`; pin `createdAt` to the test clock; mutation logs are Python reprs (`ast.literal_eval`); `${date}::timestamp(3)` in raw SQL; `COLLATE "C"`; a new settings screen joins `SETTINGS_SCREENS`; `backup-api.spec.ts` runs only under `pnpm e2e:web`.

**Older, still true:** Write/Edit/Bash decode backslash-u escapes (build such characters with `String.fromCharCode`/`chr(92)`); patch scripts via the Write tool, `’` in single-quoted TS test names; Arabic catalog strings have no Latin letters; no team/league/broadcaster names; run vitest from the repo root; main-safe code at Chromium 68 (no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, CSS `min()`/`max()` in main.js; probe new TV files for core-js injections); the mutation runner: `check` first, no source edits or other tests until `DONE`.

**CI and GitHub:** the repo is PRIVATE except during CI (public before a push to an open PR, a rerun or a PR create, wait ~30 s; private right after; ~20 s before the next git call). Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back.

**The shell on this PC:** heavy work one at a time, `--workers=2` for e2e; before every pnpm/node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`; Docker paths need `MSYS_NO_PATHCONV=1`; Python `newline=""`, `python -X utf8`; no `jq` (`gh --jq`); wait with `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree; `git -C "<wt>"` and absolute paths.
- Commits: scoped `git add`, `git diff --cached --name-only`, `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- Keep the repo publish-safe: no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red; a red from the CI environment is a needs-you.
- Production: nothing before step 34; each deploy, production migration, store submission, bucket setting and production data write (incl. `pnpm licence … --yes` against production) needs Omar's one-word OK. A local dev migration is test-only.
- CLAUDE.md edits need Omar's direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 224's calls (72a; reversible until step 34; ADR-016 §A and §E "Built in step 72a"):** the licence key (device ID's master after "Allow", else a random seed the backup never carries, chosen once per install); the clock's floor never takes the TV's own clock; a stale token locks every state where the TV's rule locks; the first check after the live screen (not during onboarding); the dev config's block (no rule, 42 days, 7 days' grace).
- **Found in leg 224, for Omar (not blocking):** a TV that never reaches our server from its first start never gets a config, so no rule ever locks it. Options: (1) leave it (today; ADR-016 §C: no config, no lock); (2) lock (`unchecked`) after `trialDays` with no config ever (risk: TVs where our API is blocked lock even where the lock should be off).
- **Jerusalem in the city list** (not blocking): 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
- **Earlier calls:** leg 223's (71d), 222's (71c2), 221's (71c1), 220's (69h), 218–219's.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e unticked though their sub-steps are done; step 69 open for 69g.
- **main.js at 97%:** the pairing screen as a lazy file (10.7 KB) is the next lever.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`); consider adding to Samsung's "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?" and to the LG ticket the Paymentwall `email` and `uid` questions.
2. **72a (no UI):** skim ADR-016 §A "Decided in step 72a" (the licence key) and §E "Built in step 72a". By hand: `pnpm web:dev` and `pnpm dev`, add a source, then in the browser console `await __LABLO_TEST__.checkLicence()` → `{state: 'exempt', …}` (the dev config has no locking rule).
3. **The never-online TV** above: answer 1 or 2.
4. **71d / 71c2 / 71c1 (no UI):** `docs/runbooks/licence.md`; web.md "Paymentwall's pingback" and "The licence routes", "By hand".
5. **69h, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (row 7) opens on "Choose your city" under "Prayer times: On"; UP, OK: "Off", the page's one row; OK: On again; choose Makkah: "Ramadan countdown" and "Remove the city" end the page; OK on "Remove the city": the question, "Cancel" focused; LEFT (RIGHT in Arabic), OK: four rows. `?locale=ar-SA` for Arabic.
6. **Jerusalem:** answer 1, 2 or 3.
7. **Native read (Arabic):** 69h's 14 strings, 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, earlier lists.
8. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
9. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g, 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); the licence worker on both TVs.
10. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8): the Samsung Partner application by 1 Dec (tomorrow); the two store tickets by 3 Dec; the publishing company and counsel by 5 Dec; **step 34's accounts and keys by 10 Dec**: the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`; Paymentwall's pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3, the product ids; **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key** (runbook config.md "The licence block"); he puts the values in Vercel and a gitignored `.env` himself.
- **At the LG TV:** Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:** the ToS/privacy text for a paid app (terms still say "free of charge"), the refund policy, the DMCA agent; a household's data deletion (licence.md case 6); the privacy text names funnel telemetry, the chosen city, and now **the licence's per-TV id (from the device ID after "Allow", else a random id) and its consent wording**; ADR-016's licence data kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-eight CLAUDE.md gaps wait for his word:** 1–28 `git show d05d5fd:HANDOVER.md`; 29–47 `5fffb27`; 48–54 `081c1ee`; 55 `e85772d`; 56 `6235456`; 57 `b54b260`; 58–74 leg 219's handover (`git show a55c0c7:HANDOVER.md`); 75 (leg 220), 76 (221), 77 (222), 78 (223) as in `git show a0867b9:HANDOVER.md`. Candidate 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests (a test that reads the constant can't catch its mutant); a new `ConfigPolicy` field reaches every literal policy in tests.
