# Lablo IPTV: relay leg 230 opening prompt (written by leg 229, 2026-12-01)

You are leg 230 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–228** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73a. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 680 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 229 (this one): step 73b refined and split; 73b1 built and merged** (PR #266 as `c283585`; 9/9 after one `rerun --failed` of an artifact upload's `ECONNRESET`). RELAY 73b's "Refined in leg 229" and 73b1's "Done in leg 229"; architecture.md and ADR-016 §B "Built in step 73b1".
  - **The join is a licence run** (`LicenceRunRequest.household: {label, code}`, main's `checkNow({label, code})`): the worker derives the typed code's key and asks `POST /v1/licence/seat` (never the create: a mistyped code is a 404, the new `LicenceFailure` `unknown`); it keeps `{code, key}` only once the token is taken.
  - **The seat list and the removal:** the licence worker's `seats({base, code?})` and `remove({base, seat, code?})` (each in a worker of its own: `DataEngine.licenceSeats`/`licenceRemoveSeat`; main's host adds `configRequest.base`). They use the kept TV key and the kept code, or a typed code (a TV with no seat freeing a seat on a full code). Labels are opened on the TV (`null` → "A TV"). Nothing kept → `refused`, nothing sent.
  - **licence.js** (`seats.ts`, `SeatsScreens.tsx`): "Type a Lablo code" (`licence-join`: the own keyboard's field, `data-editing` on its `main`), "Your TVs" (`licence-tvs`), "Remove …?" (`licence-remove`: Cancel first). A removal runs `checkNow()` so the page follows.
  - **The page's buttons** (`householdActions`):
    - no seat: `make` (no code kept) or `add` ("Add this TV": a code kept), then `join`;
    - a seat and a code: `show`, `tvs`;
    - a seat and no code: `join`.
    - "Add this TV" opens the code screen **after the parental PIN** when one is set: only a brand-new code shows at once.
  - **Found by the e2e:** the "joined" line stayed after this TV removed itself (it now shows only with a seat); "Add this TV" first showed no code; Your TVs' rows clipped 2 px with Larger text (`height: auto` in licence.css now).
  - **Checks:**
    - unit: full `pnpm test` 12,259 passed; lint, typecheck;
    - e2e: `licence-seats.spec.ts` 3/3, the licence specs 24/24, `e2e:web` seats/household/voucher 6/6, text-fit 4/4;
    - `verify:engines --self-test` ok; mutation 65/65 (`artifacts/mutate73b1.py`).
    - Sizes: **main.js 491.6 of 500 KB on Tizen (98%, +2.3: the English words)**, webOS 476.0; licence.js 18.5; ar.js 69.5; licence worker 112.1 of 150.
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**
- **Next: step 73b2** (the link by pairing purpose `link`). Refine it first.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 73** (grep `^- \[ \] 73\. `: 73a, 73b with its "Refined in leg 229", 73b1 done, **73b2**, 73c); the last progress rows (228, 229).
2. **PLAN-2 §6.2** and **ADR-016** §B (the `link` envelope: the code's text sealed to the new TV's pairing key; "Built in step 70c", "73a", "73b1").
3. **The code 73b2 builds on:**
   - pairing:
     - the protocol: `packages/protocol/src/pairing.ts` (`PAIR_PURPOSES` = add, check; `pairStatusFits`; 73b2 adds `link` and decides its statuses);
     - the TV side: `packages/data/src/pair-service.ts` (`open(base, purpose)`, `poll()` reads the payload as JSON through `pairPayloadSchema`: a link's payload is the code's text, so it needs `openHouseholdLink`), the pair worker, `apps/tv/src/pairing/` (`pair-state.ts`, `PairPage.tsx`, `pair-qr.ts`: main.js, 10.7 KB);
     - the server: `apps/web/src/server/pair.ts` (it keeps the purpose and answers it on `GET /v1/pair/:code`);
     - the phone page: `apps/web/src/phone/` (`flows.ts`, `form.ts`, `PhonePage.tsx`; `p=check` → `p=link`);
     - `e2e/pairing-steps.ts`;
   - the household: `@lablo/crypto`'s `sealHouseholdLink`/`openHouseholdLink`; `licence-service.ts` (73b1's join: a new TV that opened the code joins with `checkNow({label, code})`; the TV already in seals its **kept** code in the licence worker, so the code never reaches main);
   - licence.js: `seats.ts` (the join screen and Your TVs: 73b2 adds "Add a TV" there), `lock-card.ts` ("I already have a licence" still opens the Licence page: 73b2 opens the link screen), `licence-page.ts`.
4. **Memory:** iptv-pairing-test-gotchas, iptv-ui-test-gotchas (leg 229's cases), iptv-web-backend-gotchas, iptv-crypto-gotchas, iptv-own-keyboard-gotchas, iptv-tv-bundle-polyfills (**main.js 491.6, 98%**: pairing's lazy file is the lever), iptv-store-build-test-copy, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap, iptv-ci-media-ffmpeg-apt, iptv-text-fit-check.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -3`: this handover's commit, `1a8226b` (RELAY tick 73b1), `c283585` (PR #266's merge);
   - `origin/main` = `c283585`; `origin/relay/iptv-20261101-214120` = `7fa7ca9` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 73b2: refine against the code first** (standard done), and write what changes into RELAY 73b2. Points to settle:
   - **The budget first:** main.js is at 491.6 of 500 KB. A `link` flow in main's pairing code doesn't fit, so move the pairing screen (`apps/tv/src/pairing/`, 10.7 KB) to a lazy file first (its own lazy file, or licence.js for the link screen alone with pairing's states kept shared), or put the link screen in licence.js with its own small state driving the pair worker. Check `APP_LAZY` rules (tools/build/src/lazy-files.ts) and memory iptv-store-build-test-copy.
   - **The new TV:** a link screen (QR + the 8-character short code, purpose `link`) from the lock card's "I already have a licence" and the page's "Type a Lablo code", with "Type the Lablo code instead" (73b1's screen). Its payload is the code's text sealed to the TV's key (`openHouseholdLink`, never `pairPayloadSchema`); the TV then joins with 73b1's run and reports a pairing status.
   - **A TV already in:** Your TVs › "Add a TV": types the short code (the own keyboard); the licence worker does `GET /v1/pair/:code` (must answer `link`), `sealHouseholdLink(keptCode, tvPk)`, `POST /v1/pair/:code/payload`, then the screen polls `GET /v1/pair/:code/status`.
   - **A phone:** the QR's link carries `&p=link`; the phone page asks for the Lablo code (26 characters) and seals it the same way.
   - **The server:** `PAIR_PURPOSES` gains `link` (stored, answered); decide the link's statuses (`pairStatusFits`).
   - **No plaintext:** the code sealed to the new TV's key; the `e2e:web` pattern (`licence-seats-api.spec.ts`, `pairing-api.spec.ts`).
   - If it's too big for one leg, split it again (e.g. TV-to-TV first, the phone second).
4. **Build:**
   - tests first, then local checks: `pnpm test`, lint, typecheck, `build:tv` sizes;
   - the e2e specs it touches, plus a grep of all `e2e/` for changed hook shapes, button indices or row counts;
   - text-fit for every new screen at both text sizes;
   - mutation, with the hand list written first and each mutant checked observable. Run text-fit and e2e mutants away from XX:59.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Secrets scan of `c283585..HEAD`. Make the repo public, wait ~30 s, push, `gh pr create`, wait ~25 s.
   - Wait in foreground loops of at most 540 s.
   - Green: `gh pr merge N --merge`, then private at once. Red: private first, read the log (`##[error]` lines too). A known flake or an infrastructure blip gets `gh run rerun <id> --failed` (public again).
   - Then `git fetch`, `git merge --ff-only origin/main`, tick 73b2, add the row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit, on `1a8226b`, on `c283585` (= origin/main). Both are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds the e2e rows.
- **The relay run:** session 229 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (no server code changed in 73a or 73b1), `apps/web/src/generated/prisma`, `dist/` (leg 229's `build:tv`), `.cache/*`;
  - in `artifacts/`: `mutate73b1.py` (65 mutants; imports `mutate63a.py`'s runner), `mutate73b1-unit.log`, `mutate73b1-e2e.log`, `test73b1.log`, `lint73b1.log`, `buildtv73b1.log`, `engines73b1.log`, `e2e73b1-*.log`;
  - screenshots `artifacts/screenshots/licence-seats-{en,ar}-{join,tvs,remove}.png`, `licence-seats-en-full.png`, and `text-fit/*-licence-{join-problem,join-full,tvs,remove}.png`.
- **Docker:** `lablo-web-postgres-1` is up. Some node processes from e2e runs may linger; a fresh `pnpm e2e` reuses or restarts its servers.

## Verified vs not
- **Verified (leg 229):** CI on PR #266 (9/9). Locally:
  - the full unit suite, lint, typecheck, `build:tv`;
  - the new e2e specs (stand-in and real API), the licence specs, text-fit 4/4, `verify:engines --self-test`;
  - mutation 65/65.
- **Not verified:**
  - the full `pnpm e2e` locally (CI ran it);
  - the join/list/removal on a real TV (scrypt for a typed code takes seconds there: "Adding this TV…");
  - 73a's list: the household made on a real TV, the PIN pad over licence.js on a TV;
  - 72d's list: the clock-jump watch on a real TV; the voucher redeemed from the TV (74a builds the entry);
  - earlier legs' lists:
    - on the TVs or the Chromium 68 walk: the lock card; the webOS Back from the card; "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - outside parties: Paymentwall's real pingbacks; Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (73b1):**
- **The Licence page's buttons** (`licenceActions` = check, `householdActions(view)`, close). Close is:
  - `licence/actions/3` with no seat (make/add, join);
  - `actions/3` with a seat and a code (show, tvs);
  - `actions/2` with a seat and no code (join).
  - After a join, Back returns to the page at the third button. Grep e2e for `licence/actions/` when buttons change.
- **A failed create keeps its code**, so its retry is "Add this TV" (`licence-add`), not "Make" (`licence-make`): specs that retry a failed make press the same index.
- **`front.forwarded`/`received` include the CORS preflight (OPTIONS, 204):** filter by `method === 'POST'`.
- **The e2e config server is the worker's:** a stand-in's `requests` and `households` accumulate across a file's tests. Slice from the index the test started at, and `households.clear()` where a test seeds them.
- **The stand-in** (`tools/engines/src/licence-stand-in.ts`):
  - it keeps households: create and join seat the TV; 404, 401 and 409 as the server;
  - `seat(householdId, auth, sealedLabel)` adds a TV a test sealed (`deriveHouseholdKey` of a known code, `householdKeys`, `sealSeatLabel`);
  - a seated TV's check counts its seats unless `next.seats` is set;
  - `join` answers joins (default: `household`'s answer).
- **ListRow is a fixed-height channel row (`overflow: hidden`):** reused for two lines elsewhere, it clips with Larger text. Give it `height: auto` in that screen's CSS, and run `verify:engines --self-test`.
- **Text-fit flakes seen:** Follows' "add" row-1 `data-scan` (once), and the resumed-player Back (`player/actions/0` vs `live/channels/`). Rerun the one test.
- **CI:** an artifact upload's `ECONNRESET` fails a job whose tests all passed (`##[error]Failed to CreateArtifact`): `rerun --failed`.
- **Test helpers:** a default parameter turns `undefined` into the default; use `null` as the "none" sentinel.
- **Mutation:** a guard that only a state the UI prevents can reach is dead code; remove it rather than keep an equivalent mutant. The runner's outer `timeout` may exit 124 after `DONE`; check `check` passes (sources restored).

**Leg 228 (73a), still true:**
- **`LicenceResult` and `LicenceView` carry `household`.** Every literal result or view in tests needs it (`backup-api.spec.ts`'s `checkLicence()` toEqual, `test/licence-worker-bundle.test.ts`).
- **The household record:** `kv` `licence.household` holds `{code, key}` or a restore's `{code}`. `readHousehold` refuses a code that isn't exactly a TV's and a key that isn't 32 bytes.
- **A read-only database test fails at the first write:** put earlier records first through a separate opening.
- **A mutant must change what a test can see** (not a throwaway copy, not an unreached path). Python heredocs turn `\\n` into a newline: write patch scripts with the Write tool, and use `chr(92)`.
- **The bundle test's realm** fills `crypto.getRandomValues` with 7s.

**Leg 227 and earlier, still true:**
- **Clocks:** `page.clock` moves main only; use `installTvClock` (e2e/tv-clock.ts) for workers. `setSystemTime` doesn't move `performance.now()`. Never judge a text-fit run or a mutant at XX:59.
- **Signals and the navigator:** write two signals a computed reads in one `batch`. The navigator tells its listeners inside its own batch: defer a listener's push or pop by a microtask. A feature screen added to the live navigator later joins `covered` in main.tsx's lock trigger (licence.js's screens don't).
- **Settings:** `live.clock` lags by up to a minute. A conditional Settings row goes last (`SETTINGS_SHOWN`); a new settings screen joins `SETTINGS_SCREENS`.
- **Specs:** `backup-api`, `licence-voucher-api`, `licence-household-api` and `licence-seats-api` run only under `pnpm e2e:web` (they are listed in both Playwright configs).
- **Test values:** pin timeouts, caps, intervals and storage keys by value. A new `ConfigPolicy` field reaches every literal policy in tests. Use canonical `bytes32`/`bytes16` test ids; `parseArgs` refuses `--opt -value`.
- **Escapes:** Write, Edit and Bash decode backslash-u escapes. Arabic catalog strings have no Latin letters. No team, league or broadcaster names. Run vitest from the repo root.
- **Main-safe code at Chromium 68:**
  - none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled` or `hasOwn`;
  - no CSS `min()`/`max()` in main.js;
  - probe new TV files for core-js injections.

**CI and GitHub:**
- **Visibility:** the repo is PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~20 s before the next git call.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59, an artifact upload's ECONNRESET.

**The shell on this PC:**
- Run heavy work one at a time; use `--workers=2` for e2e. A Bash call is capped at 10 minutes.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`). Wait with `read -t N < /dev/zero`.

## Working rules
- **Git:**
  - never call EnterWorktree; use `git -C "<wt>"` and absolute paths;
  - commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 229's calls (73b1; reversible until step 34; RELAY 73b's "Refined in leg 229" and 73b1's "Done"):**
  - 73b split into 73b1 (typed code, Your TVs) and 73b2 (link by pairing);
  - a typed code asks `seat` only, never the create (a mistyped code never makes a household);
  - the code is kept only after a join's token;
  - a code kept with no seat (a failed create's, a restore's, this TV removed) shows "Add this TV", and the code then shows after the parental PIN when one is set;
  - Your TVs and the removal need no PIN (anyone at the TV can remove a TV; a removed TV keeps its code);
  - the lock card's "I already have a licence" still opens the Licence page until 73b2.
- **Earlier legs' calls** (73a's, 72a–72d's and before) stand as written in RELAY.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today: removal needs none); 2. yes, when a PIN is set.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; step 73's parent and 73b's line stay open until 73b2 and 73c.
- **main.js at 98% (491.6 KB):** move the pairing screen to a lazy file (10.7 KB) before more main-side code. The English catalog lives in main: each batch of strings costs main bytes.
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages (Samsung);
  - the extras test's real timers; text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding:
   - to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?";
   - to the LG ticket: the Paymentwall `email` and `uid` questions.
   - **The Samsung Partner application was due 1 Dec.**
2. **73b1, press these keys:** `pnpm exec playwright test e2e/licence-seats.spec.ts --headed --workers=1`. It shows Settings › Licence with no seat: "Type a Lablo code", a code no TVs use, then the right code in lower case. Then Your TVs (three, "This TV" marked), Remove another TV (Cancel first), Remove this TV, and "Add this TV". The full-code test shows "See the TVs".
   - Screenshots: `artifacts/screenshots/licence-seats-*.png`.
   - Native read (Arabic): the 29 `licence.*` strings added in `apps/tv/src/i18n/ar.ts` after `licence.codeDone` (`licence.add` … `licence.removeFailed`).
3. **73a, press these keys:** `pnpm exec playwright test e2e/licence-household.spec.ts --headed --workers=1`.
4. **72d:** `pnpm exec playwright test e2e/licence-time.spec.ts --headed --workers=1`.
5. **72c:** `pnpm exec playwright test e2e/licence-lock.spec.ts --headed`.
6. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
7. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
8. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - the licence worker, the chip, licence.js's pages and the lock card on both TVs;
   - a typed Lablo code's scrypt time on each TV.
9. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, and the licence's per-TV id and its consent wording;
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-nine CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidate 80 (leg 225):** before a PR, grep all of `e2e/` (including the `e2e:web` specs) for what the change touches, because a full local `pnpm e2e` isn't run.
  - **Candidate 81 (leg 226):** in a test that asserts something never happens, first prove the recorder catches it when it does happen.
  - **Candidate 82 (leg 227):** a test that pins time must move every clock the code under test reads (main and its workers), and show the move reached each one.
  - **Candidate 83 (leg 228):** before a mutation run, check each mutant changes something a named test can observe; rewrite or drop the ones that don't.
  - **Candidate 84 (leg 229):** a status line or button that depends on a past action must also be checked against the view after a later change (this TV removed, a failed create's kept code): drive the e2e through the follow-on state, not only the happy path.
