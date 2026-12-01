# Lablo IPTV: relay leg 236 opening prompt (written by leg 235, 2026-12-01)

You are leg 236 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–234** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 715 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 235 (this one): step 74a1 built, mutated and merged; 74a2 refined.** PR #271 merged as `e26051b`.
  - **What moved:** licence.js's 87 English words left `apps/tv/src/i18n/en.ts` (main.js) for `apps/tv/src/i18n/en-licence.ts` (`EN_LICENCE`, `LicenceKey`). licence.js's `APP_LAZY` line (`tools/build/src/lazy-files.ts`) lists that file, so the build fails if main.js holds it. Main keeps `licence.chip` (the live header's countdown).
  - **How they load:** `openLicence` (`apps/tv/src/licence/screens/licence.ts`) calls `addEnglish(EN_LICENCE)` first. `addEnglish` (`apps/tv/src/i18n/loaded.ts`) makes a new `LOADED.en = { ...LOADED.en, ...words }`, so main's `EN` stays as written. ui's `createI18n` reads `catalogs.en[key]` for any key its own catalog lacks, so a runtime made earlier finds the words.
  - **Types:** `MessageKey` = main's keys | `LicenceKey` (a type-only import). Arabic stays whole in `ar.ts` (ar.js is lazy already).
  - **Tests and e2e** read `ENGLISH` (`apps/tv/src/i18n/english.ts`: both parts, never imported by the app) where they read licence words: 18 files. `test/vitest-setup.ts` adds the part as it adds Arabic.
  - **New tests:**
    - `apps/tv/src/i18n/en-licence.test.ts`, the source rule: each licence-part word is read only under `licence/screens/`, and at least once; no word of `en.ts` is read by licence.js alone; the parts share no key; together they hold Arabic's keys. It also tests `addEnglish` (a runtime made earlier, en-XA, Arabic untouched, `EN` unchanged).
    - `licence-file.test.ts`: the real licence.js loaded with main's English only.
    - `lazy-files.test.ts`: the rule and its refusal.
  - **Sizes:** main.js 494.0 → **488.7 KB** on Tizen (−5.3), 478.4 → 473.1 on webOS; licence.js 31.7 → 37.1; ar.js 72.2, settings.js 186.4, cities.js 114.0 and the workers unchanged (licence worker 116.4 of 150). No core-js module came in (per-file probe). The built licence.js opens `openLicence` with `n.aW(l)`; main exports `aW=function(e){sp.en={...sp.en,...e}}`.
  - **Gates:**
    - typecheck, lint, `build:tv`; unit 19,442 (apps/tv 6,974, the rest 12,468);
    - e2e: the licence specs and parental-first-pin 36/36 (en, ar, en-XA); `e2e:web`: voucher, household and add-tv, 6/6;
    - mutation `artifacts/mutate74a1.py`: 10/10 unit, and 2/2 e2e (the control passed; with the call removed the page showed `licence.trial` where it wants "Free trial").
  - **CI:** the first run hit two known flakes: the extras setBusy race (unit) and text-fit's XX:59 trap (e2e 2/2, both large-text runs at 07:59 UTC). One `rerun --failed` went 9/9.
  - **74a2 refined** (RELAY 74a2's "Refined in leg 235"): `Store` in platform-api with `Platform.store()`, the fake store's query controls, the worker's `purchase` (household first) and `redeem`, the engine and host plumbing.
  - **Docs:** ADR-011's amendment "A lazy file's English words"; architecture.md "Built in step 74a1"; RELAY 74a1's "Refined/Built in leg 235"; progress row 235. No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 3, 4, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 74** (grep `^- \[ \] 74\. `): 74a's "Split in leg 234", 74a1 (done), then **74a2 and its "Refined in leg 235"**; 74a3; 74b; the last progress rows (234, 235).
2. **The code 74a2 builds on** (confirm the refinement against these first):
   - `packages/platform-api/src/index.ts` (`Platform`, `PlatformId`; platform-api imports nothing) and `packages/platform-browser/src/index.ts` (+ its test), and how Tizen/webOS adapters implement `Platform` (they'd answer `store()` with `null` until 75a/76a);
   - `packages/data/src/licence-service.ts`: `run` (its create/join path, `household()`, `keepHousehold`, `readToken`, `keep`), `seatCall`, `post`, the request checks; `licence.worker.ts`; `licenceHandlers`;
   - `apps/tv/src/data/engine.ts`'s licence methods (`checkLicence`, `licenceSeats`…: one worker per call);
   - main's licence host wiring (`apps/tv/src/main.tsx`, `createLicenceFileHost({… household: {…} })`, near line 768) and the licence schedule that supplies the run's fields;
   - `packages/protocol/src/licence.ts`: `purchaseRequestSchema` (needs `country`), `licenceRedeemRequestSchema`, `voucherCode`, `storeRef`, `LICENCE_PRODUCTS`;
   - the server: `purchaseLicence` and `redeemLicence` in `apps/web/src/server/licence.ts`;
   - the stand-in `tools/engines/src/licence-stand-in.ts` (does it answer `/purchase` and `/redeem`? 74a3's e2e needs it) and `e2e/licence-voucher-api.spec.ts` (today's redeem by `fetch`).
   - **Open in the refinement:** where the TV's `country` comes from for `/purchase` (the schema requires it; the fake ignores it; Samsung's must be "retrieved from the TV": `DeviceInfo`? the config's geo?). Decide by what `info()` and the config give today, and write it into the step.
3. **Memory:** iptv-i18n-on-demand (74a1's parts and `ENGLISH`), iptv-tv-bundle-polyfills (sizes, the per-file probe), iptv-store-build-test-copy, iptv-data-layer-test-gotchas, iptv-crypto-gotchas, iptv-zod-protocol-gotchas, iptv-web-backend-gotchas, iptv-ui-test-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `b73fb30` (74a1's tick, row 235, 74a2 refined), `e26051b` (PR #271's merge = origin/main), `51501b9`, `a67ef72`;
   - `origin/relay/iptv-20261101-214120` = `51501b9` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 74a2, "`Store`, the fake store, the worker's purchase and redeem"** (Standard done: confirm the refinement against the files above, write what changed into the step, tests first).
   - **Unit tests first:** the worker's `purchase` and `redeem` against a scripted transport (bodies parsed by the protocol schemas; the household made and kept once, before the purchase; tokens verified and kept as a check's; each failure: 404 `unknown`, 409 `conflict`/`used`, the transport's); the fake store's query controls; `StoreProduct` pinned to protocol's `LICENCE_PRODUCTS`.
   - **Budgets:** main.js has 11.3 KB left (two engine methods and two host lines, about +0.5 KB); the licence worker 116.4 of 150. Probe each changed TV file for core-js (memory iptv-tv-bundle-polyfills); no `JSON.stringify` in main (the worker builds bodies by string, as `seatCall` does).
   - **No new words in en.ts:** 74a3's Buy screen words go in `en-licence.ts` (and `ar.ts`).
   - Mutation of the new logic (hand list first). No UI in 74a2: e2e and text-fit wait for 74a3.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `e26051b..HEAD`; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`; wait ~25 s;
   - wait with one background poller (`until [ "$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[] | select(.bucket=="pending")] | length')" = "0" ]; do sleep 45; done`);
   - green: `gh pr merge N --merge`, then private at once;
   - red: private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`); a known flake gets `gh run rerun <id> --failed` (public again);
   - then `git fetch`, `git merge --ff-only origin/main`, tick 74a2, add a progress row, commit.
5. **Then 74a3** (the Buy screen and the voucher entry) if the leg is still light.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `b73fb30`, `e26051b` (= origin/main), `51501b9`, `a67ef72`, `5789058`. The two after `e26051b` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 235 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (current: no web change since), `apps/web/src/generated/prisma`, `dist/` (this leg's `build:tv`, current with 74a1), `.cache/*`;
  - in `artifacts/`: `mutate74a1.py` and its `-unit`/`-e2e` logs, `e2e74a1-licence.log`, `e2eweb74a1.log`, `typecheck74a1.log`, `lint74a1.log`, `build74a1.log`, `unit74a1-tv.log`, `unit74a1-rest.log`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 74a1, by CI 9/9 (PR #271, after one rerun of two known flakes), mutation (10/10 unit, 2/2 e2e), the local gates above, and the built licence.js's call into main's `addEnglish` (read in `dist/`);
  - 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #270, #269, #268, #267) and mutation.
- **Not verified:**
  - **licence.js opened from the store build in a browser:** no e2e opens it from `dist/` (the specs use the dev server; `tv-bundle.spec.ts` covers settings.js, cities.js and ar.js). The AMD call was checked only by reading the built file;
  - **a server-side lock on the real API in e2e**: the bundled config has no locking rule, so the real server answers `exempt`. The lock is shown by the stand-in spec and by the server's unit test with a locking policy;
  - two real TVs linking each other: "Add a TV" on a real TV (the own keyboard there, a licence worker per poll on a 2020 Samsung), and the link from a real phone;
  - on the real TVs: licence.js's English words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the voucher from the TV (74a3);
  - earlier legs' lists:
    - on the TVs or the Chromium 68 walk: the lock card, the webOS Back from the card, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - outside parties: Paymentwall's real pingbacks, Samsung's open questions (71c1/71c2), and the 503s and `browser`/`fake` refusals on Vercel;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never in `en.ts`: `en-licence.test.ts` fails on a word licence.js alone reads that sits in `en.ts`, or a licence-part word read outside `licence/screens/`. A main-side word (read by main or settings.js) stays in `en.ts`.
- **Tests and e2e that read licence words import `ENGLISH`** from `apps/tv/src/i18n/english.ts`. `EN` alone lacks them: tsc flags `EN['licence.x']`, but a `words = ar ? AR : EN` union errors only where it is indexed. To test a load, set `LOADED.en = EN` (cast through `Partial`) and restore it in `afterEach`.
- **A runtime that asks a licence key before licence.js loads keeps the key** (its parse cache). Main reads none of those keys; keep it so.
- **The store build's lazy calls:** to check a lazy file's call into main without a browser, read `dist/tv/tizen/<file>.js` for the call (`n.aW(l)`) and main.js for the export (`t.aW=function…`).
- **`gh run view --log-failed` printed nothing** this leg: fetch a failed job's log with `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **Heredocs again:** a Python heredoc with `\n` in a string failed its assert; the same patch went in by the Edit tool. Patch scripts go through Write, then `python -I -X utf8 <file>`.
- **The shell's cwd** reset to the main checkout after a `cd` into the job's tmp folder: always use absolute worktree paths.

**Leg 234 (73c), still true:**
- **The real server's bundled config has `licence.rules: []`.** On `e2e:web`, every TV with no licence is `exempt`. A lock there is only the TV's own: abort its check (`page.route('**/v1/licence/check', abort)`) and move `licence.first` back (licence-voucher-api.spec.ts). An exempt TV has no Settings › Licence row. **74b's "a refund that locks at the next check" on `e2e:web` meets this:** show the server's half by the token (not `licensed`, `seats` 0) and the lock with the stand-in.
- **Two TVs in one e2e** (`e2e/two-tvs.ts`): `secondContext(browser)` passes `devices['Desktop Chrome']`, the 1920x1080 viewport and the project's `baseURL`; give the second context its own `trackErrors` and close it in `finally`.
- **A lock answered while a TV onboards races `startWatching`'s focus checks:** keep the stand-in's `next` at `null` while a TV onboards, then answer `locked` and call `checkLicence()`.
- **An equivalent mutant:** a guard whose case a later function also handles. Name it in the script and the docs. Run a comment-only control mutant before reading fast e2e kills.
- **To wait,** use `timeout N tail -f /dev/null` with N under the call's timeout (a busy-wait moved to the background).

**Leg 233 and earlier, still true:**
- **Pinned lists the full suite finds:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `tools/engines/src/pairing.test.ts`. Run `pnpm typecheck` after the LAST source change of the leg.
- **A new button before "Close"** moves every `…/actions/N` an e2e presses: grep `e2e/` for the screen's `actions/` paths.
- **A background full `pnpm test` gets reaped for memory.** In the foreground: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web --maxWorkers=3` (each under 10 minutes).
- **`apps/web/.next`** must hold every route an `e2e:web` spec needs: check `apps/web/.next/server/app/v1/` and `pnpm build:web` when one is missing (a new route in 74a2/74a3 needs none: `/purchase` and `/redeem` exist).
- **A route-dependent WHERE in `$queryRaw`:** one boolean parameter, `AND (${!link}::boolean OR "purpose" = 'link')`.
- **The licence worker's GETs** go with no headers (simple requests); its POSTs are preflighted (`content-type`).
- **Background mutation runs edit sources in place:** run nothing else on the worktree's code until `DONE`, then check `git status`.
- **The e2e walks:** the Licence page's third button (no seat) and the lock card's second open `licence-link`; `remote.go('OK', 'licence-link/actions/0')` → `licence-join/field/0`. Close is `licence/actions/3` with no seat; with a seat and a code: check, show, tvs, close. "Add a TV" is `licence-tvs/actions/0`. The remove dialog: `buttons/0` Cancel, `buttons/1` Remove. **74a3's Buy button changes these paths:** grep `e2e/` for them.
- **`e2e:web` specs** are listed in both Playwright configs; each takes its own front block (10.250–10.254 are used: the next takes `10.249.x.y`). `front.forwarded`/`received` include the CORS preflight: filter by method.
- **Licence types and records:** `LicenceResult` and `LicenceView` carry `household`; the household record is `kv` `licence.household`: `{code, key}` or a restore's `{code}`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Signals:** write two signals a computed reads in one `batch`; defer a navigator listener's push or pop by a microtask.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; canonical `bytes32`/`bytes16` test ids; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; Arabic TV catalog strings hold no Latin letters; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; no CSS `min()`/`max()` in main.js; probe new TV files for core-js injections.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
- **CI takes about 19–22 minutes** (PR #271's rerun of e2e 2/2: about 22 minutes).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race (leg 235 again), text-fit's resumed-player Back, text-fit at XX:59 (leg 235 again), and an artifact upload's ECONNRESET.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped while idle (memory bg-watcher-memory-reap).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 235's small calls** (reversible; RELAY 74a1's "Refined in leg 235" and 74a2's):
  - the English part lives beside the catalogs (`i18n/en-licence.ts`) and is listed in `APP_LAZY`, rather than under `licence/screens/`;
  - licence.js adds its words itself (`openLicence`), not main's host;
  - Arabic stays whole in `ar.ts`;
  - 74a2's shape: `Store` in platform-api with `Platform.store()` (`null` on the TVs until 75a/76a), the fake store controlled by the page's query, the household made before a purchase.
- **Earlier legs' calls** stand as written in RELAY (leg 234's stand-in licence and 74a split; leg 233's sender words, focus after a failure, "TV added" with "Done"; leg 231's `/v1/link` routes and the PIN for "Add a TV"; leg 232's preflight headers).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today: the list and removal need none; "Add a TV" asks it); 2. yes, when a PIN is set.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 98% (488.7 KB):** new licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers (its setBusy race keeps failing CI); text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding: to Samsung's, "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?"; to the LG ticket, the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec (today).**
2. **74a1, press these keys** (nothing should look different): `pnpm dev`, Settings › Licence in English: "Free trial" (or the state's word), "Check now", "Make a Lablo code"; then switch to Arabic and back. Or `pnpm exec playwright test e2e/licence.spec.ts --headed --workers=1`. A raw key such as `licence.trial` on screen is the bug this step guards against.
3. **73c:** `pnpm exec playwright test e2e/licence-two-tvs.spec.ts --headed --workers=1` (TV A and TV B, both language orders; screenshots in `artifacts/screenshots/licence-two-tvs-*.png`).
4. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; **native read (Arabic):** the 20 strings after `licence.linkType` in `apps/tv/src/i18n/ar.ts` (`licence.linkTv` … `licence.addTvJoinFailed`).
5. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
6. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
7. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
8. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
9. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs;
   - a typed Lablo code's scrypt time on each TV.
10. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
- **Ninety CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidate 88 (leg 233):** after the last source change of a leg, run the full typecheck and every test file that pins a list the change extends, and when a background full run is cut short, read its partial log for failures before leaving the rest to CI.
  - **Candidate 89 (leg 234):** an `e2e:web` spec can't show a lock from the server: the bundled config has no locking rule, so the real server answers `exempt`. Prove the server's half by its token, and the lock with the stand-in and the server's own tests.
  - **Candidate 90 (leg 235):** English words that only a lazy file reads live in that file's own part (`apps/tv/src/i18n/en-licence.ts` for licence.js), never in `en.ts`; tests and e2e read them through `ENGLISH`.
