# Lablo IPTV: relay leg 243 opening prompt (written by leg 242, 2026-12-01)

You are leg 243 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–241** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 760 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 242 (this one): 76a refined and split; 76a1 built, mutated and merged as `0730384` (PR #278).**
  - **The refinement** (RELAY 76a's "Refined in leg 242"; `docs/research/04-store-server-apis.md` §10): the TV's `webapis.billing.getProductsList` and `getUserPurchaseList` each take a `CheckValue` keyed with the DPI key. `buyItem`, verify and apply take none. `buyItem`'s `payDetail` carries the `InvoiceID` on `SUCCESS`. The country comes from `webapis.productinfo.getSystemConfig(…CONFIG_KEY_SERVICE_COUNTRY)`.
  - **The design call** (no needs-you: the safe default, reversible until step 34): our server makes both lists' CheckValues, so the DPI key never ships in the app. Also: no country-availability call; the custom ID is the household id; `productinfo` stays in every build, and the Partner build adds `billing` and `sso.partner`. Samsung's ticket gained Q7 ("may our server make the CheckValue?").
  - **The split:** 76a1 (the server and the TV's ask, done), **76a2 (the store on the TV: yours)**, 76a3 (its e2e).
  - **76a1** (architecture.md "Built in step 76a1"; ADR-016 §G):
    - protocol's `samsungListRequestSchema` / `samsungListResponseSchema` (`{appId, zone, checkValue}`), `SAMSUNG_LIST_PAGES_MAX` (20) and `SAMSUNG_ZONES`;
    - apps/web's `POST /v1/licence/samsung`: the product list's value for any known TV and its country; the household's purchase list's (one page, 1–20) for a TV that proves the household; 401/404; 503 before the database while Samsung's env is unset; its own limit (`licence-store`, 60/10 min); nothing written; no call out;
    - packages/data's `LicenceService.samsungList({base, list, country, page?})` and the licence worker's `samsungList` RPC handler. Without the kept TV key, or without the household for the purchase list, it answers `refused` and sends nothing; 404 is `unknown`; a bad answer is `status`.
  - **Gates:** typecheck, lint; unit outside `apps/tv` 12,717; `test:web` 305; mutation `artifacts/mutate76a1.py` 20/20 after a passing control in each of three groups.
  - **Sizes:** main.js unchanged (Tizen 489.0 KB = 98%, webOS 476.9); licence.js 50.1 of 200; the licence worker 119.4 of 150.
  - **CI:** 8/9 first; `media` failed installing Playwright's fonts (Ubuntu's mirror timed out); passed on `rerun --failed`. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 76** (grep `76a. \*\*The adapter`): the "Refined in leg 242" block, 76a2 and 76a3;
   - the last progress rows (241, 242).
2. **For 76a2:**
   - `docs/research/04-store-server-apis.md` §10 (the TV's calls, with quotes) and §3 (the purchase list's fields);
   - platform-api's `Store`, `ReceiptStore`, `StoreShelf`, `StoreBuy`, `StoreReceipt` (`packages/platform-api/src/index.ts` ~line 197–290);
   - leg 240's `packages/platform-webos/src/paymentwall.ts` and its test: the vendor-adapter pattern (logic apart from the DOM/`webapis`, time limits, `paymentwallPrice` for `Intl` prices in English);
   - `packages/platform-tizen/src/index.ts` (`createTizenPlatform`, the `webapis` slice, `attempt`);
   - `apps/tv/src/platform.ts` (the desktop's `?store=paymentwall` switch);
   - `apps/tv/src/licence/screens/buy.ts` (`shelved`, `buy`, `post`, `pending`, "Try again"; `BuyHost.id()`);
   - `apps/tv/src/data/engine.ts` ~line 831–850 (`licenceSeats`, `licenceHouseholdId`: the pattern for a `licenceSamsungList`);
   - `platforms/tizen/config.xml`, `tools/build/src/platform-files.ts` (`checkConfigXml`, `FOREIGN_MARKERS`), `tools/build/src/release-check.ts`, `tv-defines.config.ts` (`PAYMENTWALL_PROJECT_KEY`'s pattern for a build value).
3. **Memory:** iptv-tv-bundle-polyfills (main.js at 98%, no `JSON.stringify` in main), iptv-store-build-test-copy, iptv-ui-test-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-web-backend-gotchas (leg 242's touch list), iptv-zod-protocol-gotchas.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `e1aff25` (RELAY tick 76a1, row 242), `0730384` (PR #278's merge = origin/main), `0b5c15e`;
   - `origin/relay/iptv-20261101-214120` = `0b5c15e` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 76a2, the Samsung store on the TV: refine first** (Standard done: write what the refinement changed into RELAY 76a2; split it if it won't fit one leg). Starting points (leg 242's sketch, not law):
   - **The adapter** (`packages/platform-tizen/src/samsung-checkout.ts`): a `ReceiptStore` with `id` `samsung`. Its logic is apart from `webapis` (a `SamsungBilling` slice, unit-tested with a fake). It covers:
     - **the shelf:** the TV's country (`CONFIG_KEY_SERVICE_COUNTRY`, upper case, else no shelf), the server's key, `getProductsList(appId, country, "100", "1", checkValue, zone, …)`, `apiResult` parsed (a JSON string), our two ids (`LABLO_PASS_1Y`, `LABLO_LIFETIME`; pin them to apps/web's `STORE_PRODUCT_IDS` as paymentwall's are), the price written by `Intl` in English from `Price` and `CurrencyID`;
     - **`buy`:** `buyItem(appId, zone, paymentDetails, …)` with `OrderItemID`, `OrderTitle` (the item's title), `OrderTotal` (`Price` as text), `OrderCurrencyID` and `OrderCustomID` (the household id). `SUCCESS` takes the `InvoiceID` from `payDetail` (string or object) as the receipt, which must pass protocol's `storeRef`, else `failed`. `CANCEL` is `cancelled`; anything else, `onerror` or a throw is `failed`;
     - **`restore()`:** the purchase list page by page (a key per page, to `EOF`, at most 20), giving our products' invoices neither cancelled nor applied.
   - **The way to the server:** the `Store` methods need the key, but platform-api can't import data. Leg 242's idea: a structural `StoreKeys`/`StoreServer` type in platform-api passed to `products(...)` and `restore(...)`, which Paymentwall's store and the fake ignore. The app side is `engine.licenceSamsungList(...)` (like `licenceHouseholdId`) → licence.js's host (`BuyHost`) → the store. The key and the app id/zone from `products()` are kept in the store for `buy`.
   - **The Buy screen:** at its opening, post what `restore()` gives (each as a purchase run, as `pending` is) before the shelf.
   - **The Partner build:** a build value (like `PAYMENTWALL_PROJECT_KEY`: e.g. `SAMSUNG_CHECKOUT` false until Samsung's Q1 answer) and a second config.xml (or template) adding `http://developer.samsung.com/privilege/billing` and `…/sso.partner`. Cover it in `checkConfigXml` and `release:check`; add a webOS foreign marker for the Samsung store (e.g. `getUserPurchaseList`). The desktop dev app gets `?store=samsung` for 76a3 (a fake `webapis.billing`).
   - **main.js is at 98% (489.0 of 500 KB):** `buyItem` needs a JSON string, and `JSON.stringify` in a main-bundled file pulls core-js. Build the string by hand (escape the title) or load the store with licence.js (lazy, 50.1 of 200). Run the per-file polyfill probe and record the sizes.
   - Tests first; mutation with the hand list written first; e2e is 76a3's (en and ar, the stand-in route too).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `0730384..HEAD` for secrets; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` says 9**.
   - Wait in bounded foreground loops (`for i in $(seq 1 11); do …; timeout 45 tail -f /dev/null; done; true`).
   - **Green:** `gh pr merge N --merge`, then private at once.
   - **Red:** wait for the run to end; read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `e1aff25`, `0730384` (= origin/main), `0b5c15e` (= origin/relay), `ca93e31`, `8292233`, `be7b7be`.
  - The two after `0730384` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_test` is remade per `test:web`.
- **The relay run:** session 242 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: this leg's `build:tv` (today's TV source);
  - `apps/web/.next`: leg 241's clean build (76a1 added a route since; `build:web` again before any `e2e:web`);
  - `artifacts/`: `mutate76a1.py`, `mutate76a1-out/`, `typecheck76a1.log`, `lint76a1.log`, `unit76a1-rest.log`, `testweb76a1.log`, `buildtv76a1.log`, `sizes76a1-before.txt`, plus earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 76a1, by CI 9/9 (PR #278), mutation 20/20 and the local gates: the two CheckValues against Python's hmac, the route's refusals, and nothing written;
  - 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #277–#267) and mutation.
- **Not verified:**
  - **Samsung's store on any TV** (76a2 builds it, 76b needs Partner status, the DPI portal and the Samsung). Untested: whether Samsung accepts a server-made CheckValue (ticket Q7), `getSystemConfig`'s country format, the real `payDetail` shape, and whether `buyItem` needs `sso.partner`;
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
- **A new licence route's touch list:** a `LICENCE_LIMITS` entry with its own scope (`licence.web.test.ts` pins the whole map); `test/lint-web-outbound.test.ts`'s file list; every `SamsungCheckout` fake gets the interface's new methods; read Samsung's setup before any database call.
- **zod/mini `discriminatedUnion`:** an unknown or missing discriminator gives `invalid_union@<key>`; the other branch's keys are dropped from the output.
- **CI `media` flake:** Playwright's font install failing on Ubuntu mirror timeouts (`Installation process exited with code: 100`): wait for the run to end, then `rerun --failed`. Its rerun took about 23 minutes (the benchmark step).
- **Samsung's long pages truncate in web-fetch** (35–40%). Ask for a re-read from the offset, or read the official sample zip as files (`python -I` + `zipfile`, redacting `securityKey`, never extracting or running it).
- **Patch scripts:** a Python heredoc with typographic apostrophes broke bash's parse. Write patch scripts with the Write tool into `$CLAUDE_JOB_DIR/tmp` and run them.
- **A `cd` in a Bash call moves the session's directory** (it did, to the worktree and `artifacts/`): use absolute paths.

**Leg 241 (75a2b), still true:**
- **A pingback store on `e2e:web`:** the test plays the vendor's server with Node `fetch` straight to the API, sending what the fake SDK recorded. **Front block 10.247 is used: the next `-api` spec takes `10.246.x.y`.**
- **`page.unroute(CHECK)` mid-wait** makes the TV `exempt` (no locking rule).
- **Mutation runner:** keep each mutant's output and grep where it failed. Start each side with a comment-only control (vite for TV code, `cmd /c "pnpm build:web && …"` for server e2e; plain vitest for unit-level server code needs no build).
- **`sed -i` on a line holding a regex literal** matched nothing and said nothing: use Edit, and check `git diff --stat`.

**Leg 240 (75a2a), still true:**
- **Paymentwall's SDK, read as files:**
  - Leaving the card window calls `onClose`, **then** the failure callback with code 1000.
  - Success comes before the form closes.
  - "Product is not found" (1001) leaves the preloader up.
  - `initSession` with an empty answer hangs the preloader for ever.
  - `pwsmart.css` has global `html, body` and `input` rules.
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
- **The fake store in e2e:** `FAKE_STORE_PRICES`; `&store=cancel|fail|none` after onboarding; `&store=paymentwall` with `servePaymentwall` before the first load.
- **The household before the buy;** one ask per run (`household`/`purchase`/`voucher`).
- **platform-browser never reaches a TV bundle;** TV-side files with new API names need the per-file probe (`tools/build/src/zz-polyfill-probe.ts`, deleted after; transformSync with bundle.ts's preset).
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
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Make it public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Make it private right after, then wait ~25 s before the next git call.
- **Known flakes:**
  - `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back, text-fit at XX:59;
  - an artifact upload's ECONNRESET;
  - **the media job's Playwright font install (leg 242)**.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped (memory).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets. Vendors' SDKs and their test keys never go in the repo; **Samsung's DPI security key never goes in the TV app or the repo** (76a1: the server makes the CheckValues).
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 242's calls** (RELAY 76a's "Refined in leg 242"; reversible until step 34):
  - the server makes both Samsung lists' CheckValues and gives the app id and zone with them;
  - no `getServiceCountryAvailability` call;
  - the custom ID is the household id, and no `webapis.sso`;
  - `productinfo` stays in every build, and the Partner build adds `billing` and `sso.partner`;
  - the purchase list's key goes to any known TV that proves the household (as the seat list does);
  - its rate limit is 60 per 10 minutes.
- **Leg 240's small calls** (RELAY 75a2's "Refined in leg 240"):
  - the `Store` union by `id`; a `null` shelf country for Paymentwall;
  - the adapter's time limits (20 s load, 30 s show, 300 ms keyup); 12 checks 5 s apart, then "Check again";
  - the wait ended by the licence from any check;
  - the Arabic-only English line; no brand name in the wait's lines; prices written by `Intl` in English;
  - Paymentwall's stylesheets on only while its form is open.
- **Leg 239's calls stand:** the floor as code constants (pass US$5, lifetime US$15); the price checked after the unknown household or product; 400 `price`; the hex `uid`, with the base64url id still taken. Omar's "2" (Paymentwall's Smart TV SDK) is in RELAY 75a and ADR-016.
- **Earlier legs' calls stand:**
  - 74b: a voucher thanks only when its answer is a licence; `restore()` belongs to 76a (now 76a2);
  - 74a3: Buy opens with no store and takes vouchers; a receipt the server didn't take is kept, with "Try again";
  - 74a2/74a1: a purchase and a voucher are licence runs; the household is made by a create before the buy; `Platform.store` is optional.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **The store tickets** (`docs/store/payments-questions.md`): unanswered. Samsung's now has **7 questions** (Q7 added this leg). Their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; step 75 is open for 75b; 76a is open for 76a2 and 76a3.
- **main.js at 98% (489.0 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever; the Samsung store may belong in licence.js.
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung);
  - the extras test's real timers; text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - **Samsung's now ends with Q7:** may our server compute the `CheckValue` for `getProductsList`/`getUserPurchaseList`, so the DPI key never ships in the app?
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **76a1 (server only, nothing to press):** ADR-016 §G "Built in step 76a1", runbook web.md "Samsung's lists' CheckValues". By hand after `pnpm web:dev` with Samsung's env unset: `POST /v1/licence/samsung` answers 503.
3. **75a2b (nothing to press):** run `pnpm exec playwright test -c playwright.web.config.ts e2e/licence-paymentwall-api.spec.ts --headed --workers=1` after `pnpm build:web` (needs the local database).
4. **75a2a, press these keys** (or `pnpm exec playwright test e2e/licence-paymentwall.spec.ts --headed --workers=1`):
   - Settings › Licence › "Buy a licence": the two offers at `$19.99` and `$49.99` (in Arabic, the line «شاشات الدفع باللغة الإنجليزية.» under them).
   - OK on Lifetime: Paymentwall's form opens and the arrows don't move Lablo's focus.
   - OK pays, OK closes: "Confirming your payment…" with Close only; once the licence comes, your Lablo code, then the thanks.
   - **Native read (Arabic):** the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
5. **75a1 (server only):** ADR-016's "Amended in step 75a1", runbook web.md step 8, config.md's "The LG's lock rule". Are the floors right (US$5 pass, US$15 lifetime)?
6. **74b:** `e2e/licence-reviewer.spec.ts` and `e2e/licence-reinstall.spec.ts` (`--headed --workers=1`).
7. **74a3:** `e2e/licence-buy.spec.ts --headed --workers=1`; native read of the 24 strings after `'lock.have'` in `ar.ts`.
8. **74a1:** Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
9. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
10. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
11. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
12. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
13. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
14. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs, a reinstall keeping the licence;
    - on the LG with Paymentwall's sandbox (75b); on the Samsung with Checkout's staging zone (76b);
    - a typed Lablo code's scrypt time on each TV.
15. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, the licence's per-TV id and its consent wording, and **on the LG, Paymentwall's own payment screens and script** (they take the card details and the buyer's email, never Lablo; Lablo turns its Google Analytics off);
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Ninety-seven CLAUDE.md gaps wait for his word:**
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
