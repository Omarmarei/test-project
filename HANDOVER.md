# Lablo IPTV: relay leg 244 opening prompt (written by leg 243, 2026-12-01)

You are leg 244 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–242** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 770 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 243 (this one): 76a2 refined, built, mutated and merged as `885c11d` (PR #279, 9/9 on the first run).**
  - **The refinement** (RELAY 76a2's "Refined in leg 243"): the store loads with **licence.js**, not main.js (98% full). It is platform-tizen's own entry `@lablo/platform-tizen/checkout` (`packages/platform-tizen/src/samsung-checkout.ts`, never re-exported by the index; the lint's entry-point list), and `APP_LAZY` gives that file to licence.js only. licence.js makes the store (`apps/tv/src/licence/screens/samsung-store.ts`, `licence.ts`) on a Tizen build with `__SAMSUNG_CHECKOUT__`, or on the desktop with `?store=samsung`. Its keys come from the household host's `samsungList` (main's `engine.licenceSamsungList`). So no `Store` method takes the server.
  - **Built** (architecture.md "Built in step 76a2"; ADR-016 §G "Built in step 76a2"):
    - `createSamsungStore({billing, keys})`: the shelf (`getProductsList(appId, country, 100, 1, checkValue, zone)` in the TV's service country; `LABLO_PASS_1Y`/`LABLO_LIFETIME` at `Intl`'s English prices); `buyItem` (paymentDetails by hand with `jsonText`; the invoice id as the receipt; **a `SUCCESS` without a readable `InvoiceID` reads the purchase list for that product's unapplied invoice**; 15 minutes, then failed); `restore(customId)` (a key per page, at most 20; invoices neither cancelled nor applied, `true` or `"true"`); `samsungBilling(window)` (the `webapis` side).
    - `Store.restore(customId)` (platform-api). **The fake store's `restore` changed:** it gave every purchase of the page; now it gives one held purchase with `?store-held=pass|lifetime`, once, else none.
    - **The Buy screen** posts the store's purchases at its opening (a receipt store, a shelf naming the country, a Lablo code kept: `view.household`) before the offers, each as a purchase run in `buying`; a refusal is `unconfirmed` ("Try again"), the rest wait; all taken: the thanks. No new words.
    - **The Partner build:** `SAMSUNG_CHECKOUT` (false) in `tv-defines.config.ts` → `__SAMSUNG_CHECKOUT__` (`TvDefines.samsungCheckout`). `platforms/tizen/config.xml` has a `<!-- {{checkout}} -->` slot that `fillCheckout` fills with `billing` and `sso.partner` only when on. `checkConfigXml(text, version, checkout)` wants both or neither, and `productinfo` always. `release:check` checks both fillings. The webOS foreign marker is `getUserPurchaseList`.
  - **Gates:** typecheck, lint; unit apps/tv 7,166, the rest 12,765; e2e (stand-in) Buy, Paymentwall, reviewer, reinstall 14/14; mutation `artifacts/mutate76a2.py` 54/54 with a passing control in each of five groups.
  - **Sizes:** main.js Tizen 489.3 KB (+0.3, 98%), webOS 477.2; licence.js 50.6 of 200; the licence worker 119.4 of 150. With the flag on (a one-off Partner build in `artifacts/partner76a2/`), Tizen's licence.js is 55.0 (the store 4.4 KB) and main.js unchanged. Per-file probe: no new core-js module.
  - **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 76** (grep `76a. \*\*The adapter`): "Refined in leg 242", 76a2 with "Refined in leg 243", and **76a3**;
   - the last progress rows (242, 243).
2. **For 76a3:**
   - architecture.md "Built in step 76a2" (the store's behaviour, which the e2e must show) and "Built in step 75a2a"/"75a2b" (Paymentwall's e2e pattern: `e2e/fake-pwsmart.ts`, `e2e/licence-paymentwall.spec.ts`, `e2e/licence-paymentwall-api.spec.ts`);
   - `packages/platform-tizen/src/samsung-checkout.ts` (`SamsungWebApis`: what a fake `window.webapis` needs: `billing.getProductsList`/`getUserPurchaseList`/`buyItem` and `productinfo.getSystemConfig` with `ProductInfoConfigKey.CONFIG_KEY_SERVICE_COUNTRY`);
   - `apps/tv/src/licence/screens/licence.ts` (the `?store=samsung` switch: the desktop takes the Samsung store over the fake only when `window.webapis` has billing, and the household host has `samsungList`);
   - `e2e/config-server.ts` (the licence stand-in: **it has no `/v1/licence/samsung` yet**) and `e2e/licence-buy.spec.ts`, `e2e/licence-buy-api.spec.ts`;
   - apps/web's `samsungList` route (`apps/web/src/server/licence.ts`) and `apps/web/test/licence-samsung.web.test.ts` (Samsung's env for the real API).
3. **Memory:** iptv-ui-test-gotchas (licence e2e recipes), iptv-e2e-tv-clock, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-web-backend-gotchas, mutation-script-windows, iptv-tv-bundle-polyfills.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `6be3261` (RELAY tick 76a2, row 243), `885c11d` (PR #279's merge = origin/main), `2bd4e2a`;
   - `origin/relay/iptv-20261101-214120` = `2bd4e2a` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 76a3, the Samsung store's e2e: refine first** (Standard done: write what the refinement changed into RELAY 76a3; split it if it won't fit one leg). Starting points, not law:
   - **A fake `webapis`** (`e2e/fake-samsung-billing.ts`, by `addInitScript` before the first load, with `?store=samsung`). It plays Samsung: the product list (prices per country), `buyItem` (`SUCCESS` with `payDetail` `{"InvoiceID":…}`, `CANCEL`, `FAILED`, no `payDetail`), and the purchase list (pages, applied and cancelled flags). It records each call's app id, check value and zone, so a test can assert that the TV used the server's key.
   - **The stand-in** (`e2e/config-server.ts`) answers `POST /v1/licence/samsung` (`{appId, zone, checkValue}`; a purchase-list key only with the household's proof). Its purchase route takes a `samsung` receipt. Reset its log and answers in `afterEach`.
   - **Specs, en and ar:** a lifetime bought (the receipt posted with the shelf's country and store `samsung`, the code it made, the thanks); a cancel (quietly back); a failure (the line); a `SUCCESS` without `InvoiceID` (the purchase list's invoice posted); the restore at opening (a code kept, an unapplied invoice in the fake list: "Completing your purchase…", then the thanks; no buy); no shelf for a TV country that isn't two letters.
   - **`e2e:web`** on the real API (front block `10.246.x.y`; list the spec in both Playwright configs): `SAMSUNG_*` env for the web server. The real server can't verify a fake invoice (it calls Samsung's DPI), so the purchase is out of reach there. Cover what the route gives: the TV's shelf with the real route's key (the fake records the check value; compare it with an HMAC the test computes with the test env's key), and the purchase list's key only with a household. Check how `licence-samsung.web.test.ts` sets Samsung's env, and how the web e2e server gets env (memory iptv-web-backend-gotchas).
   - **No text-fit run:** 76a2 added no words.
   - Mutation with the hand list written first (TV-side e2e mutants via vite; server ones need `build:web`, run last, then `build:web` again).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `885c11d..HEAD` for secrets; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` says 9**.
   - Wait in bounded foreground loops (`for i in $(seq 1 11); do …; timeout 45 tail -f /dev/null; done; true`). Leg 243's run took 19 minutes.
   - **Green:** `gh pr merge N --merge`, then private at once.
   - **Red:** wait for the run to end; read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit. 76a closes with 76a3 (tick 76a too).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `6be3261`, `885c11d` (= origin/main), `2bd4e2a` (= origin/relay), `5e1ab71`, `e1aff25`, `0730384`.
  - The two after `885c11d` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_test` is remade per `test:web`.
- **The relay run:** session 243 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: this leg's `build:tv` (flag off; today's TV source);
  - `apps/web/.next`: leg 241's build (76a1 added a route since; `build:web` again before any `e2e:web`);
  - `artifacts/`: `mutate76a2.py`, `mutate76a2-out/`, `mutate76a2-*.log`, `partner76a2/` (the one-off Partner build), `typecheck76a2.log`, `lint76a2.log`, `unit76a2-*.log`, `buildtv76a2*.log`, `e2e76a2-buy.log`, `probe76a2.txt`, `releasecheck76a2.log`, plus earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 76a2, by CI 9/9 (PR #279), mutation 54/54, the local gates and the stand-in e2e of the Buy flows;
  - the Partner build's manifest and sizes, by a one-off local build (not committed with the flag on);
  - 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #278–#267) and mutation.
- **Not verified:**
  - **The Samsung store in a browser** (76a3's fake `webapis`) and **on any TV** (76b needs Partner status, the DPI portal and the Samsung). Untested: whether Samsung accepts a server-made CheckValue (ticket Q7), `getSystemConfig`'s country format, page numbers as numbers, the real `payDetail` shape, whether `buyItem` needs `sso.partner`;
  - **Paymentwall's real SDK anywhere** (75b, needs Omar's account and the LG);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`);
  - the Buy screen and vouchers on a real TV; licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - **earlier legs' lists:**
    - on the real TVs: licence.js's words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch;
    - the lock card, the webOS Back from it, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group;
    - prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **Build constants in unit tests:** vitest defines no `__PLATFORM__` or `__SAMSUNG_CHECKOUT__`. `apps/tv/src/lazy/licence-file.test.ts` loads the real licence.ts, so it stubs both (`vi.stubGlobal`, then `vi.unstubAllGlobals()`). A new define read in licence.js or main code that a test loads needs the same.
- **Code another build must drop:** write the `__PLATFORM__`/flag condition with the build's literals at the call site (`(__PLATFORM__ === 'tizen' && __SAMSUNG_CHECKOUT__) || …`). A helper taking the flags as parameters defeats tree-shaking. A package module only a lazy file uses gets its own entry (package `exports` + the lint's entry-point list) and an `APP_LAZY` rule. Re-exporting it from the index would put it in main.js.
- **Mutation:** a guard that another guard covers survives (Paymentwall's shelf had no country, so the country guard hid the store guard). Give the test an input that passes every other guard.
- **The patch-script heredoc broke again on typographic apostrophes** (`’` in test titles): write patch scripts with the Write tool into `$CLAUDE_JOB_DIR/tmp` (`C:\Users\Omarm\.claude\jobs\<id>\tmp`).
- **A one-off build with a flag on:** `sed -i` the constant, `pnpm build:tv --platform tizen --target app --skip-package --out artifacts/<dir>`, `sed -i` back, and check `git diff --stat tv-defines.config.ts`.
- **CI:** 9/9 in 19 minutes on the first run.

**Leg 242 (76a1), still true:**
- **A new licence route's touch list:** a `LICENCE_LIMITS` entry with its own scope (`licence.web.test.ts` pins the whole map); `test/lint-web-outbound.test.ts`'s file list; every `SamsungCheckout` fake gets the interface's new methods; read Samsung's setup before any database call.
- **zod/mini `discriminatedUnion`:** an unknown or missing discriminator gives `invalid_union@<key>`; the other branch's keys are dropped from the output.
- **CI `media` flake:** Playwright's font install failing on Ubuntu mirror timeouts (`Installation process exited with code: 100`): wait for the run to end, then `rerun --failed`.
- **Samsung's long pages truncate in web-fetch** (35–40%): ask for a re-read from the offset, or read the official sample zip as files (`python -I` + `zipfile`, redacting `securityKey`, never extracting or running it).
- **A `cd` in a Bash call moves the session's directory:** use absolute paths.

**Leg 241 (75a2b), still true:**
- **A pingback store on `e2e:web`:** the test plays the vendor's server with Node `fetch` straight to the API, sending what the fake SDK recorded. **Front block 10.247 is used: the next `-api` spec takes `10.246.x.y`.**
- **`page.unroute(CHECK)` mid-wait** makes the TV `exempt` (no locking rule).
- **Mutation runner:** keep each mutant's output and grep where it failed. Start each side with a comment-only control (vite for TV code, `cmd /c "pnpm build:web && …"` for server e2e; plain vitest for unit-level code needs no build).
- **`sed -i` on a line holding a regex literal** matched nothing and said nothing: use Edit, and check `git diff --stat`.

**Leg 240 (75a2a), still true:**
- **Paymentwall's SDK, read as files:** leaving the card window calls `onClose`, **then** the failure callback with code 1000; success comes before the form closes; "Product is not found" (1001) leaves the preloader up; `initSession` with an empty answer hangs the preloader for ever; `pwsmart.css` has global `html, body` and `input` rules.
- **`new URLSearchParams(...)` in a main-bundled TV file** pulls three core-js modules into every main.js: use a regex on `location.search`.
- **A test helper `settle()` on real `setTimeout` hangs under fake timers:** check `vi.isFakeTimers()`.
- **e2e mutants killed in ~9 s can be real:** reproduce one alone.

**Leg 239 (75a1), still true:**
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys.** Don't retry or work around it.
- **CI on a server-only change:** `engines` and `media` show "skipping" and count among the 9.

**Leg 238 (74b) and earlier, still true:**
- **A voucher run that worked may give no licence:** read `status.state` before thanking.
- **A reinstall in e2e:** `?device=<unique>`, `uploadBackup()`, the gallery-page `wipe()`, `page.goto` with the same query.
- **A web mutant leaves `apps/web/.next` built with it:** run it last and `pnpm build:web` again.
- **Background CI pollers get reaped for memory:** bounded foreground loops; foreground `sleep` is blocked, `timeout N tail -f /dev/null` isn't.
- **"Buy a licence" sits before "Close"** for a trial, a lock or a pass.
- **The stand-in's request log and answers persist across tests in one Playwright worker:** reset them in `afterEach`.
- **A default parameter swallows an explicit `undefined`:** use a named sentinel. **VNode walks miss element props.**
- **The fake store in e2e:** `FAKE_STORE_PRICES`; `&store=cancel|fail|none` after onboarding; `&store=paymentwall` with `servePaymentwall` before the first load; **`&store-held=pass|lifetime` (76a2) for a purchase the server lacks.**
- **The household before the buy;** one ask per run (`household`/`purchase`/`voucher`).
- **platform-browser never reaches a TV bundle;** TV-side files with new API names need the per-file probe (a `tools/build/src/zz-*.ts` file running transformSync with bundle.ts's preset against `git show HEAD:<f>`, deleted after).
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`. Arabic TV strings hold no Latin letters.
- **`gh run view --log-failed` printed nothing:** use `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **Mutation:** name equivalent mutants; start with a comment-only control; check each kill failed a test.
- **Pinned lists:**
  - a new licence.js screen joins `licence-file.test.ts`'s `screens`;
  - a new `StandInSession` field reaches `pairing.test.ts`;
  - a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`;
  - run `pnpm typecheck` after the LAST source change.
- **A background full `pnpm test` gets reaped:** in the foreground, `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider --maxWorkers=3`.
- **`e2e:web` specs** are listed in both Playwright configs.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes (build them with `String.fromCharCode` or `slash + 'u'`); no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~25 s before the next git call.
- **Known flakes:**
  - `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back, text-fit at XX:59;
  - an artifact upload's ECONNRESET;
  - the media job's Playwright font install (leg 242).

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped (memory).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets. Vendors' SDKs and their test keys never go in the repo; **Samsung's DPI security key never goes in the TV app or the repo** (the server makes the CheckValues; an e2e uses a made-up key in the test env).
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 243's calls** (RELAY 76a2's "Refined in leg 243"; reversible until step 34):
  - the Samsung store loads with licence.js and is made there, its keys given when it is made;
  - `Store.restore(customId)`; the restore at the Buy screen's opening only with a Lablo code kept, before the offers;
  - a `SUCCESS` without a readable invoice id takes the purchase list's unapplied invoice of that product; a purchase with no answer in 15 minutes is failed (restore brings it later);
  - one config.xml with a slot, not a second file; `SAMSUNG_CHECKOUT` false until Samsung's Q1 answer;
  - the fake store's `restore` gives only `?store-held`'s purchase, once.
- **Leg 242's calls:** the server makes both Samsung lists' CheckValues and gives the app id and zone with them; no `getServiceCountryAvailability` call; the custom ID is the household id, no `webapis.sso`; `productinfo` in every build, `billing` and `sso.partner` in the Partner build; the purchase list's key to any known TV that proves the household; its limit 60 per 10 minutes.
- **Leg 240's small calls** (RELAY 75a2's "Refined in leg 240"): the `Store` union by `id`; a `null` shelf country for Paymentwall; the adapter's time limits (20 s load, 30 s show, 300 ms keyup); 12 checks 5 s apart, then "Check again"; the wait ended by the licence from any check; the Arabic-only English line; no brand name in the wait's lines; prices written by `Intl` in English; Paymentwall's stylesheets on only while its form is open.
- **Leg 239's calls stand:** the floor as code constants (pass US$5, lifetime US$15); the price checked after the unknown household or product; 400 `price`; the hex `uid`, with the base64url id still taken. Omar's "2" (Paymentwall's Smart TV SDK) is in RELAY 75a and ADR-016.
- **Earlier legs' calls stand:**
  - 74b: a voucher thanks only when its answer is a licence;
  - 74a3: Buy opens with no store and takes vouchers; a receipt the server didn't take is kept, with "Try again";
  - 74a2/74a1: a purchase and a voucher are licence runs; the household is made by a create before the buy; `Platform.store` is optional.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **The store tickets** (`docs/store/payments-questions.md`): unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?). Their answers can change steps 72–76; Q1's answer flips `SAMSUNG_CHECKOUT`.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; step 75 is open for 75b; 76a is open for 76a3.
- **main.js at 98% (489.3 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever.
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung);
  - the extras test's real timers; text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7 (may our server compute the `CheckValue`?).
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **76a2, press these keys** (desktop: `pnpm web:dev` with the local database, then `pnpm dev`; the local API takes the fake store's receipts):
   - Settings › Licence › "Make a Lablo code" (the code shows), then reload with `&store-held=lifetime` added to the address.
   - Settings › Licence › "Buy a licence": "Completing your purchase…", then the thanks; no offer was pressed.
   - Open "Buy a licence" again: the offers, with nothing posted (the held purchase is given once).
   - Code to read: architecture.md "Built in step 76a2"; ADR-016 §G "Built in step 76a2"; `platforms/tizen/config.xml`'s Checkout slot.
3. **76a1 (server only):** ADR-016 §G "Built in step 76a1", runbook web.md "Samsung's lists' CheckValues". By hand after `pnpm web:dev` with Samsung's env unset: `POST /v1/licence/samsung` answers 503.
4. **75a2b:** `pnpm exec playwright test -c playwright.web.config.ts e2e/licence-paymentwall-api.spec.ts --headed --workers=1` after `pnpm build:web` (needs the local database).
5. **75a2a, press these keys** (or `pnpm exec playwright test e2e/licence-paymentwall.spec.ts --headed --workers=1`):
   - Settings › Licence › "Buy a licence": the two offers at `$19.99` and `$49.99` (in Arabic, the line «شاشات الدفع باللغة الإنجليزية.» under them).
   - OK on Lifetime: Paymentwall's form opens and the arrows don't move Lablo's focus.
   - OK pays, OK closes: "Confirming your payment…" with Close only; once the licence comes, your Lablo code, then the thanks.
   - **Native read (Arabic):** the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
6. **75a1 (server only):** ADR-016's "Amended in step 75a1", runbook web.md step 8, config.md's "The LG's lock rule". Are the floors right (US$5 pass, US$15 lifetime)?
7. **74b:** `e2e/licence-reviewer.spec.ts` and `e2e/licence-reinstall.spec.ts` (`--headed --workers=1`).
8. **74a3:** `e2e/licence-buy.spec.ts --headed --workers=1`; native read of the 24 strings after `'lock.have'` in `ar.ts`.
9. **74a1:** Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
10. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
11. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
12. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
13. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
14. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
15. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs, a reinstall keeping the licence;
    - on the LG with Paymentwall's sandbox (75b); on the Samsung with Checkout's staging zone (76b);
    - a typed Lablo code's scrypt time on each TV.
16. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings: counsel's draft, the store placeholders, the check's own test fixtures).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - Paymentwall's setup:
      - the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3;
      - the products `LABLO_PASS_1Y` and `LABLO_LIFETIME` with prices per region;
      - the custom pingback parameter `REVENUE_PAYMENT`; Evaluation Mode for the sandbox;
      - **the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`** (committed; the secret key stays on Vercel);
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key** (runbook config.md "The licence block");
    - he puts the values in Vercel and a gitignored `.env` himself.
  - **When Samsung answers Q1 (Checkout for this seller):** `SAMSUNG_CHECKOUT` in `tv-defines.config.ts` turns on (the Partner build's privileges and the store).
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, the licence's per-TV id and its consent wording, and **on the LG, Paymentwall's own payment screens and script** (they take the card details and the buyer's email, never Lablo; Lablo turns its Google Analytics off);
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Ninety-eight CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): as in `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidate 94 (leg 239):** never sign live calls to a vendor with keys published in its SDK tests or docs; settle vendor questions from the docs and public files, and ask the vendor or Omar for the rest.
  - **Candidate 95 (leg 240):** never load a vendor's script in tests: e2e serve a fake for its exact address and assert nothing else of the vendor's or of Google's was fetched; a vendor's code in the TV app keeps its stylesheets and key handlers on only while its own screens are open.
  - **Candidate 96 (leg 241):** when a vendor tells our server about a purchase itself (a pingback), the e2e plays the vendor's server with exactly what the TV gave the vendor's form (ids, product), signed as the vendor signs, so a TV-side id bug fails at the server.
  - **Candidate 97 (leg 242):** a vendor key that signs requests (Samsung's DPI key) stays on our server, even where the vendor's samples use it on the TV; when a TV API needs a value made with it, the server makes that value for a TV that proves who it is, and the TV never holds the key.
  - **Candidate 98 (leg 243):** code that only one build or only a lazy file may hold is chosen by the build's literal constants at the call site, and a package module only a lazy file uses gets its own entry and the lazy file's `APP_LAZY` rule; the build's foreign markers prove the other builds don't hold it.
