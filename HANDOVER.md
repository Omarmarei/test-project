# Lablo IPTV: relay leg 229 opening prompt (written by leg 228, 2026-12-01)

You are leg 229 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–227** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 670 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 228 (this one): step 73a refined, built and merged** (PR #265 as `f4fc0d7`; CI 9/9 on the first run). RELAY 73a's "Refined in leg 228", architecture.md "Built in step 73a", ADR-016 §B "Built in step 73a".
  - **Settings › Licence** (licence.js) has a third button between "Check now" and "Close": "Make a Lablo code" while the TV has no seat (`view.seats === 0`, a code kept or not), "Show the Lablo code" with a seat and a code kept, none with a seat and no code kept (a line says the code is on the other TVs). With no seat a line says what the code is for. `licenceActions(view, household)` in `licence-page.ts`; the zone's count follows the view while the page is open.
  - **The create is a licence run** (`LicenceRunRequest.household: {label}`, main's `checkNow({label})`): the licence worker takes the kept code or makes one, derives its key (scrypt) when not kept, keeps `{code, key}` in `kv` `licence.household` (`household-record.ts`) **before** sending `POST /v1/licence/household` (exactly 7 fields, the label sealed under the label key). Failures as the check's, plus `conflict` (409); no policy → `refused`; a code that can't be kept → `storage`, nothing sent.
  - **Main** gets only `LicenceResult.household` / `LicenceView.household`; licence.js reads the code through `DataEngine.licenceCode()` (the worker's `code()` RPC). The label is the brand and model (`seatLabel`, 40 characters).
  - **Shown once** (the code screen `licence-code`, `CodeScreen.tsx`) right after a create that worked, only over the Licence page; then "Show" asks the parental PIN (main's `parental.ask`) when one is set, at once when none is (`lockState().pin`).
  - **The backup** seals the code as the document's last field `household: {code}` (`withHousehold`, never the key); each of the three restores takes it out (`splitHousehold`) and keeps `{code}` (no key) only where the TV keeps no code (`keepRestoredCode`). A restored code with no seat shows "Make a Lablo code", which seats the TV with that same code (the server's create on a known household with the right `auth` is a join).
  - **The stand-in** answers `/v1/licence/household` (`config.licence.household`, one seat by default; `requests` now carry `path`).
  - **Checks:** tests first (21 worker tests failed before the code). Full `pnpm test` 12,104 passed (then the bundled-worker test: the result's new field, plus a create in the gated Chromium 68 bundle with the real scrypt). Lint, typecheck. e2e: `licence-household.spec.ts` 2/2, `licence-household-api.spec.ts` 2/2 (`e2e:web`), `e2e:web` 45/45, licence/backup/parental specs 36/36, text-fit 4/4. Mutation 52/52 (`artifacts/mutate73a.py`). Sizes: **main.js 489.3 of 500 KB on Tizen (+1.2, 98%)**, webOS 473.8; licence.js 9.5; settings.js 186.4; ar.js 67.0; licence worker 109.8 of 150; backup worker 104.7.
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**
- **Next: step 73b** (add and remove TVs). Refine it first.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (decisions 1, 2, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 73** (grep `^- \[ \] 73\. `: 73a's "Refined in leg 228", 73b, 73c); the last progress rows (legs 227, 228).
2. **PLAN-2 §6.2** and **ADR-016** §B (the household, the `link` envelope, "Built in step 70c", "Built in step 73a"), §F (the routes `seat`, `seats`, `seat/remove`, "Built in step 71b2": the list and the removal need the household's `auth` and a TV the server knows, not a seat).
3. **The code 73b builds on:**
   - the TV: `packages/data/src/licence-service.ts` (the run, the create, `code()`), `household-record.ts`; `apps/tv/src/licence/screens/` (`licence-page.ts`, `household.ts`, `CodeScreen.tsx`, `LicencePage.tsx`, `lock-card.ts`: "I already have a licence" opens the Licence page until 73b); `apps/tv/src/licence/licence-schedule.ts` (`checkNow({label})`); `apps/tv/src/lazy/licence-file.ts`;
   - pairing: `packages/protocol/src/pairing.ts` (73b adds the purpose `link`), `@lablo/crypto`'s `sealHouseholdLink`/`openHouseholdLink`, the pair worker and the pairing screen (main: 10.7 KB, the lever if 73b needs main-side code), `e2e/pairing-steps.ts`;
   - the server: `apps/web/src/server/licence.ts` (`joinHousehold`, `listSeats`, `removeSeat`, `seatsOf`);
   - the own keyboard (typing the Lablo code: `readBackupCode` reads a typed code), `apps/tv/src/onboarding/restore-code.ts` (the backup code typed at a first start: the pattern for typing 26 characters).
4. **Memory:** iptv-ui-test-gotchas, iptv-pairing-test-gotchas, iptv-web-backend-gotchas, iptv-crypto-gotchas, iptv-data-layer-test-gotchas, iptv-own-keyboard-gotchas, iptv-tv-bundle-polyfills (**main.js 489.3, 98%**), iptv-store-build-test-copy (licence.js), mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap, iptv-ci-media-ffmpeg-apt, iptv-text-fit-check (XX:59).

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` is clean. `git -C "<wt>" log --oneline -3` shows this handover's commit, then `586d592` (RELAY tick 73a), then `f4fc0d7` (PR #265's merge). `origin/main` = `f4fc0d7`; `origin/relay/iptv-20261101-214120` = `7c666c3` (an ancestor), so the next push fast-forwards. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 73b: refine against the code first** (standard done) and write what changes into RELAY 73b. Points to settle:
   - **"I already have a licence" on a new TV** (the lock card's button and the Licence page): it shows a QR and a short code (pairing's new purpose `link`); **a TV already in** opens "Add a TV" (where: the Licence page's household button set, or a "Your TVs" screen in licence.js) and types the short code, or the phone scans the QR; it sends `sealHouseholdLink(code, tvPk)` as the pairing payload. The new TV opens it (`openHouseholdLink`), keeps the code (the worker's `kv` `licence.household`, as a restore does: `{code}`), and joins (`POST /v1/licence/seat`, the create's fields). Decide whether the join is a new run kind (`household: {label, join: true}` → `/seat`) or the create's route (the server seats a TV that creates a known household with the right `auth`: the create already joins).
   - **Or the user types the Lablo code** (26 characters; the own keyboard; `readBackupCode` reads it typed): a wrong code gives a household the server doesn't know (404 on `/seat`; the create would make a new one: so typing must use `/seat`, not the create).
   - **Your TVs:** the seat list (`POST /v1/licence/seats`: `auth` + a known TV, labels opened with the label key, `self` marked), "Remove" on any (`seat/remove`), at most 5; a TV that isn't seated can free a dead TV's seat. Words en/ar; text-fit for each new screen and row.
   - **Budget:** main.js is at 98% (489.3 KB). Keep 73b's screens and words in licence.js and ar.js; if pairing's `link` needs main-side code, first move the pairing screen to a lazy file (10.7 KB).
   - **No plaintext:** the link payload sealed to the new TV's key; the seats' labels sealed; the `e2e:web` spec pattern of `licence-household-api.spec.ts` (`rows()`, `leaks`).
4. **Build:** tests first, then local checks (`pnpm test`, lint, typecheck, `build:tv` sizes, the e2e specs it touches plus a grep of `e2e/` for changed hook shapes, button indices or row counts, text-fit for every new screen at both text sizes, mutation with the hand list written first). Run text-fit and e2e mutants away from XX:59.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Secrets scan of `f4fc0d7..HEAD`. Make the repo public, wait ~30 s, push, `gh pr create`, wait ~25 s.
   - Wait in foreground loops of at most 540 s (`end=$((SECONDS+540)); while …; read -t 45 < /dev/zero; done`).
   - Green: `gh pr merge N --merge`, then private at once. Red: private first, then read the log. A known flake gets a rerun (public again); a real failure gets a fix.
   - Then `git fetch`, `git merge --ff-only origin/main`, tick 73b, add the row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit, on `586d592`, on `f4fc0d7` (= origin/main). Both are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds the e2e rows (a fresh one each `e2e:web` run).
- **The relay run:** session 228 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 227's `build:web`; no server code changed in 73a), `apps/web/src/generated/prisma`, `dist/` (leg 228's `build:tv`), `.cache/*`;
  - in `artifacts/`: `mutate73a.py` (52 mutants; imports `mutate63a.py`'s runner), `mutate73a-unit.log`, `mutate73a-e2e.log`, `mutate73a-e2e2.log`, `test73a.log`, `lint73a.log`, `typecheck73a.log`, `buildtv73a.log`, `e2e73a-household.log`, `e2e73a-household-api.log`, `e2e73a-near1.log`, `e2e73a-near2.log`, `e2e73a-web.log`, `e2e73a-textfit.log`;
  - screenshots `artifacts/screenshots/licence-household-{en,ar}-{page,code,show,pin}.png` and `artifacts/screenshots/text-fit/*-licence-code.png`, `*-settings-licence-make-failed.png`.
- **Docker:** `lablo-web-postgres-1` is up; nothing else is running.

## Verified vs not
- **Verified (leg 228):** CI on PR #265 (9/9). Locally: the full unit suite, lint, typecheck, `build:tv`, the new specs (stand-in and real API), `e2e:web` 45/45, 36 nearby specs, text-fit 4/4, mutation 52/52; the create in the bundled licence worker on the Chromium 68 stand-in realm (real scrypt).
- **Not verified:**
  - the full `pnpm e2e` locally (CI ran it);
  - the household made on a real TV (scrypt N=2^15 in the licence worker on the Samsung's Chromium 76 and the LG's 79/87: seconds; the PIN pad over licence.js on a TV);
  - leg 227's list: the clock-jump watch on a real TV; the voucher redeemed from the TV itself (74a builds the entry);
  - earlier legs' lists: the card on a TV or in the Chromium 68 walk; the webOS Back from the card; "Watch" from My teams under the lock; the native read of the Arabic strings; Paymentwall's real pingbacks and Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel; 69h and the Samsung halves of 66g, 67e, 68g and 69g on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **The Licence page's buttons follow the view** (`licenceActions`): check, then make (no seat) or show (a seat and a code kept) or nothing, then close. A spec that walks to "Close" counts the household button: Close is `licence/actions/2` for a TV with no seat (licence-time, licence-voucher-api), `actions/1` for a seated TV with no code (licence.spec's pass on 2 TVs).
- **`LicenceResult` and `LicenceView` carry `household`:** every literal result or view in tests (and `backup-api.spec.ts`'s `checkLicence()` toEqual, `test/licence-worker-bundle.test.ts`) needs it.
- **The household record:** `kv` `licence.household` = `{code, key}` (the worker's), or `{code}` (a restore's: the key derived at the next create). `readHousehold` refuses a code that isn't exactly a TV's (upper case, no separators) and a key that isn't 32 bytes.
- **A read-only database test fails at the first write:** to test a later write's failure (the household's), put the earlier records first through a separate opening (the licence key here), or the test never reaches it (a survivor showed it).
- **A mutant must change what a test can see:** one that edits a throwaway copy (`JSON.parse(json).key = …`) is a no-op, and one on a path the e2e never meets (a retry that returns early) survives for that reason; check both before the run.
- **A Python heredoc's `\\n` inside a string becomes a real newline** (memory write-tool-raw-unicode-escapes): build it with `chr(92) + 'n'`.
- **The realm's `crypto.getRandomValues` fills 7s** in `test/licence-worker-bundle.test.ts`: a code and a nonce made there are known (`backupCodeText(new Uint8Array(16).fill(7))`).
- **The stand-in's `requests` carry `path`**; `config.licence.household` answers the create (reset it to `null` in `afterEach`).

**Leg 227, still true:**
- `page.clock` moves main only; for logic in a worker use `installTvClock` (e2e/tv-clock.ts) and prove the move reached the worker. A worker script served through `page.route` + `fulfill` fails every request it then makes.
- `setSystemTime` moves `Date`, not `performance.now()`. The own trial is `max(first, lockFrom) + trialDays`. Never judge a text-fit run or a mutant at XX:59.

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
- **Leg 228's calls (73a; reversible until step 34; RELAY 73a's "Refined in leg 228"):**
  - the trigger is the Licence page's "Make a Lablo code", for any TV with a licence policy (no licence needed);
  - with no parental PIN set, "Show the Lablo code" shows it at once (setting a PIN only to see the code needs a source's login typed again);
  - the label is the brand and model (40 characters), sealed;
  - a restored code with no seat offers "Make a Lablo code", which joins its household with that code (73b may word it as a join);
  - the code rides in the backup as `household: {code}` beside the profile (no profile version); a restore never replaces a TV's own code.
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
- **main.js at 98% (489.3 KB):** the pairing screen as a lazy file (10.7 KB) is the next lever, before 73b's or 74's main-side code.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?", and to the LG ticket the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **73a, press these keys:** `pnpm exec playwright test e2e/licence-household.spec.ts --headed --workers=1` (Settings › Licence: "Make a Lablo code" failing once, then the code screen; "Done"; "Show the Lablo code" at once with no PIN, then after the PIN). Screenshots: `artifacts/screenshots/licence-household-*.png`. Native read (Arabic): the 11 `licence.*` strings added in `apps/tv/src/i18n/ar.ts` (`licence.make` … `licence.codeDone`).
3. **72d (no new screen):** watch the licence over time: `pnpm exec playwright test e2e/licence-time.spec.ts --headed --workers=1` (days 41/42 counting down, the card coming at the trial's end, the grace, the clock set back). Screenshots: `artifacts/screenshots/licence-time-*.png`.
4. **72c, press these keys** (leg 226's list): `pnpm exec playwright test e2e/licence-lock.spec.ts --headed`, or by hand on a locking config: the card on Buy; GREEN/BLUE/Guide open nothing; Buy opens the Licence page; RIGHT ×3 to Settings; Back on the card gives "Exit Lablo?"; "Check now" lifts it when the licence is back; Arabic with LEFT.
5. **The never-online TV:** answer 1 or 2. **Jerusalem:** 1, 2 or 3. **Prayer alerts under the lock:** 1 or 2.
6. **72b, press these keys** (leg 225's list: the chip, the row, the page).
7. **72a (no UI):** ADR-016 §A "Decided in step 72a" and §E "Built in step 72a"; 72d's known limit in §E "Found in step 72d".
8. **71d / 71c2 / 71c1 (no UI):** `docs/runbooks/licence.md`; web.md "Paymentwall's pingback" and "The licence routes", "By hand".
9. **69h, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (row 7), as in leg 224's list.
10. **Native read (Arabic):** 72c's four strings (`lock.*` in `apps/tv/src/i18n/ar.ts`); 72b's chip «تبقّى 12 يومًا» and the page's 17 strings; 69h's 14 strings, 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, and earlier lists.
11. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
12. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); the licence worker, the chip, licence.js's page and the lock card on both TVs (webOS Back leaves from the card); the clock-jump watch after a clock change in the TV's settings.
13. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
  - **Candidate 83 (leg 228):** before a mutation run, check each mutant changes something a named test can observe (not a throwaway copy, not a path the test never reaches); rewrite or drop the ones that don't.
