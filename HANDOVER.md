# Lablo IPTV: relay leg 237 opening prompt (written by leg 236, 2026-12-01)

You are leg 237 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–235** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73, 74a1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 725 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 236 (this one): step 74a2 refined, built, mutated and merged.** PR #272 merged as `b53f873`, 9/9 on the first run.
  - **`Store` in platform-api** (`packages/platform-api/src/index.ts`; platform-api imports no protocol):
    - `products()` answers a shelf (`StoreShelf`: the `country` the store sells in, and `offers`, each a product with the store's own price text), or `null` where it can't sell;
    - `buy(product, customId)` answers `{ok: true, receipt}` or `{ok: false, failure: 'cancelled' | 'failed'}`;
    - `restore()` answers the purchases the store holds.
    - `STORE_PRODUCTS` and `STORE_IDS` (`samsung`, `fake`) are pinned to protocol's `LICENCE_PRODUCTS` and the new `PURCHASE_STORES` (`test/store-products.test.ts`).
    - **`Platform.store` is optional** (`readonly store?: Store`): Tizen and webOS have none until 76a and 75a.
  - **The fake store** (`packages/platform-browser/src/fake-store.ts`, the browser platform's `store`, made once per platform) takes its controls from the page's query:
    - `?store-pass=` and `?store-lifetime=` set the price text (default `FAKE_STORE_PRICES`: `US$19.99`, `US$49.99`); an empty value leaves that product out;
    - `?country=` sets the country (two capitals, else `US`);
    - `?store=cancel`, `fail` or `none`.
    - Receipts are `fake-` + 32 hex digits. A household id of 1–100 characters (Samsung's limit) or the buy fails.
  - **The licence worker** (`packages/data/src/licence-service.ts`):
    - A run's request takes `purchase` (`LicencePurchase`: `{country, store, product, receipt}`) or `voucher` in place of the check, one ask at a time. Each answer's token is taken by `run`'s own code, as a check's.
    - A purchase posts to `/v1/licence/purchase` for the **kept** household (a restore's code gets its key derived); none kept answers `refused` and sends nothing. 404 `unknown`, 409 `conflict`.
    - A voucher posts to `/v1/licence/redeem`. 404 `unknown`, 409 `used` (new in `LicenceFailure`).
    - No policy: `refused`.
    - `householdId()` (RPC `householdId`) answers the kept household's id: Samsung's `CustomID`.
  - **Main:**
    - the schedule's `checkNow(ask?: LicenceAsk)` (`apps/tv/src/licence/licence-schedule.ts`: a create, `{purchase}` or `{voucher}`), carried by the next run alone;
    - `DataEngine.licenceHouseholdId()`.
    - No host line yet: licence.js already holds the schedule and the platform object.
  - **Leg 235's refinement, corrected** (RELAY 74a2's "Refined and built in leg 236"):
    - Samsung's buy needs the household id before a receipt exists, so the purchase can't make the household itself. **74a3's order:** a create run (`checkNow({label})`, the "Make a Lablo code" run; harmless when the TV is seated already), then `licenceHouseholdId()`, then `store.buy(product, id)`, then `checkNow({purchase: {country: shelf.country, store: store.id, product, receipt}})`.
    - A purchase and a voucher are runs, not new engine calls.
    - The country is the store's shelf's: `DeviceInfo.country` is `null` on the TVs, and the config's geo country never reaches main.
  - **Sizes:** main.js 488.7 → **488.9 KB** on Tizen (473.4 webOS); licence worker 116.4 → **117.8 of 150**; licence.js 37.1, ar.js 72.2 and settings.js 186.4 unchanged. No core-js module added (per-file probe). The fake store never reaches a TV bundle (`__PLATFORM__`).
  - **Gates:**
    - typecheck, lint, `build:tv`;
    - unit `apps/tv` 6,977, the rest 12,499;
    - mutation `artifacts/mutate74a2.py`: 56/56 unit, each by a failing test (checked with `ast`); two equivalents named in the script. No e2e: 74a2 has no screen.
  - **Docs:** architecture.md "Built in step 74a2"; RELAY 74a2 ticked, its "Refined and built in leg 236", 74a3's "Notes from leg 236"; progress row 236. No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (1, 2, 3, 4, 7);
   - the "Standard done" block (phase 11), with its "No TV checks for now" line;
   - **step 74** (grep `^- \[ \] 74\. `): 74a's "Split in leg 234", 74a2's "Refined and built in leg 236" (the Buy order), **74a3 and its "Notes from leg 236"**, then 74b;
   - the last progress rows (235, 236).
2. **The code 74a3 builds on** (refine against these first, and write what changed into the step):
   - licence.js's screens: `apps/tv/src/licence/screens/licence.ts` (`LicenceFileOptions`, `openLicence`), `licence-page.ts` (the page's buttons: Buy goes before "Close", and the page's "Make a Lablo code" create), `lock-card.ts` (its Buy: today it opens the page);
   - the code screen 73a made (a purchase that made the code shows it), `link.ts`/`add-tv.ts` (the own keyboard's field: the voucher entry reads like them);
   - `apps/tv/src/lazy/licence-file.ts` and main's host (`apps/tv/src/main.tsx` near line 770: `household: {…}` gains `id: () => dataEngine().licenceHouseholdId()`);
   - `packages/platform-api/src/index.ts` (`Store`) and `fake-store.ts`;
   - the licence stand-in `tools/engines/src/licence-stand-in.ts`: **it answers neither `/purchase` nor `/redeem` yet**, and the stand-in e2e needs both (`licensed()` after a purchase; 404/409 for a voucher);
   - the real routes for `e2e:web`: `purchaseLicence`/`redeemLicence` in `apps/web/src/server/licence.ts` (the fake store is refused only in production); `e2e/licence-voucher-api.spec.ts` (today's redeem by `fetch`, support's voucher CLI).
3. **Memory:** iptv-i18n-on-demand (new words in `en-licence.ts` + `ar.ts`, `ENGLISH` in tests), iptv-ui-test-gotchas (legs 228–234: licence page buttons, stand-in, two TVs), iptv-text-fit-check, iptv-store-build-test-copy (a new licence.js screen joins `licence-file.test.ts`'s `screens`), iptv-own-keyboard-gotchas, iptv-tv-bundle-polyfills, iptv-web-backend-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `8460c33` (74a2's tick, row 236), `b53f873` (PR #272's merge = origin/main), `52d3ceb`;
   - `origin/relay/iptv-20261101-214120` = `52d3ceb` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 74a3, "The Buy screen and the voucher entry"** (Standard done: refine first, tests first). In licence.js:
   - **Buy:** the 1-year pass and lifetime, each at the store's price text, "Refund within 14 days", "5 TVs". It is opened by the lock card's Buy and by the page.
   - **The Buy order** from 74a2's notes. A purchase that made the code shows it (73a's code screen).
   - **"I have a voucher":** on the own keyboard, 12 Crockford characters, `checkNow({voucher})`. Word `unknown` and `used` in the screen's own words.
   - **Failures:** a store `cancelled` (quiet: back to Buy), `failed`, no shelf (`products()` null: say the store can't sell here), and each run failure.
   - **The stand-in** answers `/purchase` and `/redeem`.
   - **e2e** en and ar (stand-in); **`e2e:web`** (the real purchase route with the fake store; its own front block, the next free is `10.249.x.y`); **text-fit** for each new screen at both sizes.
   - **Budgets:** main.js has 11.1 KB left; the host line is about +0.1 KB. All words go in `en-licence.ts` and `ar.ts`, never `en.ts`.
   - Then mutation (hand list first, an unmutated e2e control), CI, merge.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `b53f873..HEAD`; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`;
   - wait ~25 s, then **confirm `gh pr checks N --json bucket --jq length` says 9** before trusting the poller;
   - one background poller: `until [ "$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[] | select(.bucket=="pending")] | length')" = "0" ]; do sleep 45; done`;
   - green: `gh pr merge N --merge`, then private at once;
   - red: private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`); a known flake gets `gh run rerun <id> --failed` (public again);
   - then `git fetch`, `git merge --ff-only origin/main`, tick 74a3, add a progress row, commit.
5. **Then 74b** (e2e of a purchase, a restore after reinstall, a refund that locks at the next check, a reviewer voucher) if the leg is still light.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `8460c33`, `b53f873` (= origin/main), `52d3ceb`, `055d79a`, `b73fb30`. The two after `b53f873` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 236 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (current: no web change since 74a1), `apps/web/src/generated/prisma`, `dist/` (this leg's `build:tv`, current with 74a2), `.cache/*`;
  - in `artifacts/`: `mutate74a2.py` and `mutate74a2-unit.log`, `typecheck74a2.log`, `lint74a2.log`, `build74a2.log`, `unit74a2-tv.log`, `unit74a2-rest.log`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 74a2, by CI 9/9 (PR #272), mutation 56/56, the local gates above, and the bundled licence worker in a Chromium 68 realm (`test/licence-worker-bundle.test.ts`: the real scrypt's household id, a purchase and a voucher, a refusal);
  - 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #271, #270, #269, #268, #267) and mutation.
- **Not verified:**
  - **74a2's calls against the real server:** the worker's purchase and redeem bodies pass the protocol's schemas in unit tests, but no `e2e:web` drives them through the TV yet (74a3);
  - **the fake store in a browser:** unit tests only (74a3's e2e uses it);
  - licence.js opened from the store build in a browser (no e2e opens it from `dist/`);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: the real server answers `exempt`);
  - two real TVs linking each other; the link from a real phone;
  - on the real TVs: licence.js's English words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch, the voucher and Buy (74a3);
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
- **The household before the buy:** Samsung's `buyItem` takes the household id (`OrderCustomID`), so a create run comes before `store.buy`. The worker's purchase refuses (`refused`, nothing sent) with no household kept.
- **One ask per run:** the worker throws a `TypeError` for a run carrying two of `household`/`purchase`/`voucher`. The schedule keeps one pending ask: a second `checkNow(ask)` before the next run replaces the first. Show a busy state in 74a3 so the screen never sends two.
- **The CI poller's empty case:** `until [ pending = 0 ]` ends at once while no check has registered (zero checks = zero pending). Confirm 9 checks first.
- **platform-browser never reaches a TV bundle** (`__PLATFORM__` picks it; no build makes a browser bundle), so the fake store's polyfills cost no budget. TV-side files still need the per-file probe.
- **Per-file polyfill probe:** a `tools/build/src/zz-polyfill-probe.ts` with `transformSync` and bundle.ts's preset, against `git show HEAD:<f>`; delete it after. A new file has no HEAD, so every module prints as added.

**Leg 235 (74a1), still true:**
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never in `en.ts`: `en-licence.test.ts` fails on a word licence.js alone reads that sits in `en.ts`, or a licence-part word read outside `licence/screens/`.
- **Tests and e2e that read licence words import `ENGLISH`** from `apps/tv/src/i18n/english.ts`. To test a load, set `LOADED.en = EN` (cast through `Partial`) and restore it in `afterEach`.
- **A runtime that asks a licence key before licence.js loads keeps the key** (its parse cache). Main reads none of those keys; keep it so.
- **The store build's lazy calls:** read `dist/tv/tizen/<file>.js` for the call and main.js for the export.
- **`gh run view --log-failed` printed nothing:** fetch a failed job's log with `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **Patch scripts go through Write**, then `python -I -X utf8 <file>` (heredoc `\n` trouble).
- **The shell's cwd** can reset to the main checkout: always use absolute worktree paths.

**Leg 234 (73c), still true:**
- **The real server's bundled config has `licence.rules: []`.** On `e2e:web`, every TV with no licence is `exempt`. A lock there is only the TV's own: abort its check (`page.route('**/v1/licence/check', abort)`) and move `licence.first` back (licence-voucher-api.spec.ts). An exempt TV has no Settings › Licence row. **74b's refund on `e2e:web`:** show the server's half by the token (not `licensed`, `seats` 0) and the lock with the stand-in.
- **Two TVs in one e2e** (`e2e/two-tvs.ts`): `secondContext(browser)`; give the second context its own `trackErrors` and close it in `finally`.
- **A lock answered while a TV onboards races `startWatching`'s focus checks:** keep the stand-in's `next` at `null` while a TV onboards, then answer `locked` and call `checkLicence()`.
- **An equivalent mutant:** a guard whose case a later function also handles. Name it in the script and the docs. Run a comment-only control mutant before reading fast e2e kills.
- **To wait,** use `timeout N tail -f /dev/null` with N under the call's timeout.

**Leg 233 and earlier, still true:**
- **Pinned lists the full suite finds:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `tools/engines/src/pairing.test.ts`. Run `pnpm typecheck` after the LAST source change of the leg.
- **A new button before "Close"** moves every `…/actions/N` an e2e presses: grep `e2e/` for the screen's `actions/` paths (74a3's Buy does this).
- **A background full `pnpm test` gets reaped for memory.** In the foreground: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web --maxWorkers=3` (each under 10 minutes).
- **`apps/web/.next`** must hold every route an `e2e:web` spec needs (`/purchase` and `/redeem` exist).
- **A route-dependent WHERE in `$queryRaw`:** one boolean parameter.
- **The licence worker's GETs** go with no headers (simple requests); its POSTs are preflighted (`content-type`).
- **Background mutation runs edit sources in place:** run nothing else on the worktree's code until `DONE`, then check `git status`. Check each kill failed a test (`ast.literal_eval` on the log lines, a `Tests N failed` in each).
- **The e2e walks:** the Licence page's third button (no seat) and the lock card's second open `licence-link`; `remote.go('OK', 'licence-link/actions/0')` → `licence-join/field/0`. Close is `licence/actions/3` with no seat; with a seat and a code: check, show, tvs, close. "Add a TV" is `licence-tvs/actions/0`. The remove dialog: `buttons/0` Cancel, `buttons/1` Remove.
- **`e2e:web` specs** are listed in both Playwright configs; each takes its own front block (10.250–10.254 are used: the next takes `10.249.x.y`). `front.forwarded`/`received` include the CORS preflight: filter by method.
- **Licence types and records:** `LicenceResult` and `LicenceView` carry `household`; the household record is `kv` `licence.household`: `{code, key}` or a restore's `{code}`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Signals:** write two signals a computed reads in one `batch`; defer a navigator listener's push or pop by a microtask.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; canonical `bytes32`/`bytes16` test ids; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; Arabic TV catalog strings hold no Latin letters; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; no CSS `min()`/`max()` in main.js; probe new TV files for core-js injections.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
- **CI takes about 19–22 minutes** (PR #272: about 20, 9/9).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59, and an artifact upload's ECONNRESET.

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
- **Leg 236's small calls** (reversible; RELAY 74a2's "Refined and built in leg 236"):
  - a purchase and a voucher as licence runs (`checkNow(ask)`), not new engine methods;
  - the household made by a create run before the buy, the purchase refusing with none kept;
  - the country on the store's shelf (not `DeviceInfo`);
  - `Platform.store` optional; the fake's two price parameters; an empty price leaves the product out.
- **Leg 235's calls** stand (the English part in `i18n/en-licence.ts`, licence.js adds its words itself, Arabic whole in `ar.ts`).
- **Earlier legs' calls** stand as written in RELAY.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today: the list and removal need none; "Add a TV" asks it); 2. yes, when a PIN is set.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **For 76a:** the Samsung store reads the TV's country (its shelf's `country`) and passes the household id as `OrderCustomID`.
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 98% (488.9 KB):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers (its setBusy race keeps failing CI); text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding: to Samsung's, "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?"; to the LG ticket, the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **74a2:** nothing to press: it has no screen. 74a3's Buy screen is the first place to see the fake store and the purchase.
3. **74a1, press these keys** (nothing should look different): `pnpm dev`, Settings › Licence in English: "Free trial" (or the state's word), "Check now", "Make a Lablo code"; then switch to Arabic and back. Or `pnpm exec playwright test e2e/licence.spec.ts --headed --workers=1`.
4. **73c:** `pnpm exec playwright test e2e/licence-two-tvs.spec.ts --headed --workers=1`.
5. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; **native read (Arabic):** the 20 strings after `licence.linkType` in `apps/tv/src/i18n/ar.ts` (`licence.linkTv` … `licence.addTvJoinFailed`).
6. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
7. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
8. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
9. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
10. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs;
    - a typed Lablo code's scrypt time on each TV.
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
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, and the licence's per-TV id and its consent wording;
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Ninety-one CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidate 88 (leg 233):** after the last source change of a leg, run the full typecheck and every test file that pins a list the change extends, and when a background full run is cut short, read its partial log for failures before leaving the rest to CI.
  - **Candidate 89 (leg 234):** an `e2e:web` spec can't show a lock from the server: the bundled config has no locking rule, so the real server answers `exempt`. Prove the server's half by its token, and the lock with the stand-in and the server's own tests.
  - **Candidate 90 (leg 235):** English words that only a lazy file reads live in that file's own part (`apps/tv/src/i18n/en-licence.ts` for licence.js), never in `en.ts`; tests and e2e read them through `ENGLISH`.
  - **Candidate 91 (leg 236):** before trusting a "wait until no CI check is pending" loop, confirm the PR lists all its checks (9 here): with none registered yet, the loop ends at once.
