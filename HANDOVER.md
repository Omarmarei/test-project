# Lablo IPTV: relay leg 241 opening prompt (written by leg 240, 2026-12-01)

You are leg 241 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–239** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 750 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 240 (this one): 75a2 refined and split into 75a2a and 75a2b; 75a2a built, mutated and merged as `cc07438` (PR #276, 9/9 on the first run, about 18 minutes).**
  - **Types (platform-api):** `Store = ReceiptStore | PingbackStore`, told apart by `id`. A `PingbackStore` (`'paymentwall'`, `PAYMENTWALL_STORE`) answers `StorePaid` (`{ok: true}` or `StoreNoSale`) and tells the server itself. `StoreShelf.country` is `string | null`; a receipt store's shelf without a country counts as none. `STORE_IDS`/`PURCHASE_STORES` unchanged.
  - **The store:** `packages/platform-webos/src/paymentwall.ts`: `createPaymentwallStore({key, page})` (logic, unit-tested) and `paymentwallPage(window)` (DOM, held by e2e). `householdHex`, `paymentwallPrice`, `PAYMENTWALL_PRODUCT_IDS` (pinned to apps/web's `STORE_PRODUCT_IDS` in `test/store-products.test.ts`), time limits 20 s load / 30 s show / 300 ms keyup.
  - **The Buy screen** (`apps/tv/src/licence/screens/buy.ts`, `BuyScreens.tsx`): phases `paying` (no buttons, `onIntent` takes every key), `confirming` (`CONFIRM_CHECKS` 12, `CONFIRM_EVERY_MS` 5 s), `late` ("Check again" = one check); `paidArrived(product, before, view)`; `BuyScreen.english`. New words `licence.paying`, `.confirming`, `.late`, `.checkAgain`, `.paymentEnglish` in `en-licence.ts` and `ar.ts`.
  - **Wiring:** `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY` (`null` until step 34) and `DEV_PAYMENTWALL_KEY` (`'lablo_dev_paymentwall_key'`, made up) as `__PAYMENTWALL_KEY__`; `createWebosPlatform({paymentwallKey})`; the desktop's `?store=paymentwall` in `apps/tv/src/platform.ts` (a regex on `location.search`); `pwsmart` in the Tizen `FOREIGN_MARKERS`.
  - **e2e:** `e2e/fake-pwsmart.ts` (`servePaymentwall(page)`: a fake SDK served for `PAYMENTWALL_SDK_URL`, its CSS with a red `input` rule, Paymentwall's other addresses 404, Google's recorded; `paymentwallRecord`, `paymentwallStyles`) and `e2e/licence-paymentwall.spec.ts` (5 tests).
  - **Gates:** typecheck, lint, `build:tv`; unit `apps/tv` 7,153 and the rest 12,704; e2e the new spec 5/5, licence-buy/reinstall/reviewer/lock 16/16; mutation `artifacts/mutate75a2.py` 37/37 adapter, 28/28 Buy screen, 5/5 e2e after a passing control, each by a failing test.
  - **Sizes:** main.js Tizen 489.0 KB (unchanged), webOS 473.4 → 476.9 KB; licence.js 48.4 → 50.1 KB of 200; no new core-js module.
  - **Docs:** architecture.md "Built in step 75a2a"; ADR-016 §G "Built in step 75a2a"; runbook web.md step 8 (the TV's project key).
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 3, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 75a2** (grep `75a2b. \*\*The real server`): its refined plan, 75a2a's tick; the last progress rows (239, 240).
2. **For 75a2b:**
   - `apps/web/e2e/licence.spec.ts`: how it signs and sends Paymentwall pingbacks (signature version 3, the hex `uid`, `REVENUE_PAYMENT`) on `e2e:web`;
   - `e2e/licence-buy-api.spec.ts` and `e2e/licence-reinstall-api.spec.ts`: the `e2e:web` pattern (the real `next start`, `page.unroute(CHECK)`, the front block per spec);
   - `playwright.config.ts` (the `testIgnore` list of `-api` specs) and `playwright.web.config.ts` (its list): a new `-api` spec goes in both;
   - `e2e/licence-paymentwall.spec.ts` and `e2e/fake-pwsmart.ts` (this leg's: reuse `servePaymentwall`, `paymentwallRecord`).
3. **Memory:** iptv-ui-test-gotchas (legs 228–240), iptv-web-backend-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap, iptv-tv-bundle-polyfills.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `5731cc4` (RELAY tick 75a2a, row 240), `cc07438` (PR #276's merge = origin/main), `8d3bb33`;
   - `origin/relay/iptv-20261101-214120` = `8d3bb33` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 75a2b, "The real server in e2e"** (1 PR): `e2e/licence-paymentwall-api.spec.ts` on `e2e:web`:
   - front block `10.247.x.y` (10.248–10.254 are used), listed in both Playwright configs;
   - the TV onboards with `&store=paymentwall` against the real server (`servePaymentwall(page)` for the fake SDK), buys lifetime: the real create, then the fake form's `userId` (the household id's hex);
   - the test sends a signed type 0 pingback (as `apps/web/e2e/licence.spec.ts` does: `uid` = that hex, `goodsid` `LABLO_LIFETIME`, `REVENUE_PAYMENT` above the floor) while the Buy screen is `confirming`; the TV's next check answers lifetime (`page.unroute(CHECK)` so the real server answers); the thanks; a no-plaintext pass over the requests;
   - perhaps also: a pingback under the floor first (400 `price`, the TV stays `confirming`), then a good one;
   - before `e2e:web`: `pnpm build:web` (`apps/web/.next` is from 75a1's source; no web code changed since). Tests first; a short hand-written mutation list (for example the uid sent as base64url, the wrong product id); `pnpm typecheck` after the last change.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `cc07438..HEAD` (grep the diff; the "rotate the lionz password" reminder and the mock's `U`/`P` hold no secret);
   - make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`;
   - wait ~30 s, then **confirm `gh pr checks N --json bucket --jq length` says 9**;
   - wait for CI with **bounded foreground loops** (`for i in $(seq 1 11); do <pending and fail counts>; break when pending=0 or fail>0; timeout 45 tail -f /dev/null; done`, about 9 minutes per call); PR #276 took about 18 minutes;
   - green: `gh pr merge N --merge`, then private at once; red: private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`), and a known flake gets `gh run rerun <id> --failed` (public again);
   - then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick 75a2b, 75a2 and 75a (75a's parent lines: 75a1 and 75a2 done), add a progress row, commit.
5. **Then step 75b** is `[needs Omar: the Paymentwall account] [needs TV]`: it can't run yet (no account, option C). The next buildable step is **76a** (Samsung Checkout's adapter): refine it first against RELAY 76a and the store tickets (`docs/store/payments-questions.md`); if it needs Samsung's answers that haven't come, say so and pick the next step that needs neither a TV nor Omar.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `5731cc4`, `cc07438` (= origin/main), `8d3bb33` (= origin/relay), `e2fbb3c`, `f8e5fe7`. The two after `cc07438` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 240 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: this leg's `build:tv` (75a2a's source);
  - `apps/web/.next`: built from 75a1's source (no web code changed since; run `pnpm build:web` before `e2e:web` anyway);
  - in `artifacts/`: `mutate75a2.py`, `mutate75a2-unit.log`, `-buy.log`, `-e2e.log`, `typecheck75a2.log`, `lint75a2.log`, `unit75a2-tv.log`, `unit75a2-rest.log`, `buildtv75a2.log`, `e2e75a2-pw.log`, `e2e75a2-licence.log`, screenshots `licence-paymentwall-*.png`; earlier legs' files.
- **Paymentwall's real files** (`pwsmart.1.4.js`, `NetCast.js`, `html5.js`, `pwsmart.css`) were read in this job's tmp folder only; they never go in the repo.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 75a2a, by CI 9/9 (PR #276), mutation 70/70 and the local gates above: the Paymentwall store's logic against a fake gateway; the desktop wiring, the hold, the wait, the stylesheet toggle and "no Google request" against a fake SDK in Chromium (en and ar; Larger text by its attribute);
  - 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #275–#267) and mutation.
- **Not verified:**
  - **Paymentwall's real SDK anywhere** (75b, needs Omar's account and the LG): its screens, its `NetCast.js` key handling beside the app's navigator on the LG, its `history.pushState`/`history.back()` (the app sets `disableBackHistoryAPI` and uses no history), its CSS while the form is open, `getProductDetails`'s real answer shape (`amount`, `currency`) and price per country, a real pingback carrying `REVENUE_PAYMENT`, whether Paymentwall holds a product to its dashboard price when the TV sends another amount, a refund's `ref`;
  - the Larger-text check of the wait used the `data-large-text` attribute, not the setting (the lines are sized by CSS alone);
  - the real server with a Paymentwall purchase in e2e (75a2b);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`); a `lock` code on the real API through the screen;
  - the Buy screen and vouchers on a real TV; the store's `restore()` (76a); licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - on the real TVs: licence.js's English words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch, the voucher and Buy;
  - earlier legs' lists: the lock card, the webOS Back from it, and "Watch" from My teams under the lock, on the TVs or the Chromium 68 walk; the native read of the Arabic strings; Samsung's open questions (71c1/71c2), the 503s and `browser`/`fake` refusals on Vercel; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **Paymentwall's SDK, read as files:** leaving the card window calls `onClose` (the `onExit` callback, then `history.back()` on webOS UAs) **and then** the failure callback with code 1000; success comes at "Transaction Complete", before the form closes (`onExit` later); "Product is not found" (1001) calls the failure and leaves the preloader and its key handlers up; `initSession` with an empty answer leaves the preloader up for ever and Back does nothing (state `""`); `getProductDetails` throws inside its XHR callback on a network error (`eval('()')`), so its callbacks never come; `pwsmart.css` has global `html, body` and `input` rules (`!important` colour, size, indent).
- **`new URLSearchParams(...)` in a main-bundled TV file** pulls `web.url-search-params.delete/has/size` into every main.js (per file, before tree-shaking, even in a branch the platform drops): a regex literal on `location.search` instead.
- **Chromium fetches a stylesheet again when its `<link>` is re-enabled** (`disabled` toggled): count distinct URLs in a request log.
- **A test helper `settle()` on real `setTimeout` hangs under fake timers:** `buy.test.ts`'s checks `vi.isFakeTimers()` and advances them instead.
- **An async store method that awaits a loaded SDK** registers its listeners a microtask later: tests flush (`await vi.advanceTimersByTimeAsync(0)`) before firing the keyup.
- **e2e mutants killed in ~9 s with a warm dev server can be real:** reproduce one with a script that applies the mutant, runs its command and prints the failure lines (this leg's `tmp/one-mutant.py` pattern), as leg 232's lesson says.
- **A python patch passed through a Bash heredoc failed** ("unexpected EOF while looking for matching `'`") on a patch with nested quotes and backslashes: write patch scripts with the Write tool (memory use-write-tool-for-doc-batches).

**Leg 239 (75a1), still true:**
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys** (Paymentwall's SDK test project). Don't retry or work around it.
- **`apps/web/e2e/licence.spec.ts` sends its own pingbacks** (on `e2e:web`: `pnpm exec playwright test -c playwright.web.config.ts apps/web/e2e/licence.spec.ts` after `pnpm build:web`): a new required pingback field reaches it too.
- **CI on a server-only change:** `engines` and `media` show "skipping" and count among the 9.

**Leg 238 (74b) and earlier, still true:**
- **A voucher run that worked may give no licence:** a reviewer's `lock` code answers `locked`/`exempt`/`trial`; read `status.state` before thanking.
- **A reinstall in e2e:** `?device=<unique>`, `uploadBackup()`, the gallery-page `wipe()`, `page.goto` with the same query.
- **On `e2e:web`, `page.unroute(CHECK)`** lets the real server answer: `licensed` for a TV seated in a household with a licence, else `exempt`. Front blocks 10.248–10.254 are used: **the next spec takes `10.247.x.y`**.
- **A web mutant leaves `apps/web/.next` built with it:** run it last and `pnpm build:web` again before any other `e2e:web` run.
- **Background CI pollers get reaped for memory:** bounded foreground loops; foreground `sleep` is blocked, `timeout N tail -f /dev/null` isn't.
- **"Buy a licence" sits before "Close"** on the page for a trial, a lock or a pass; after a purchase the page keeps its focus index.
- **The stand-in's request log and answers persist across tests in one Playwright worker:** reset them in `afterEach` (`requests.length = 0`, `purchase`, `redeem`, `vouchers`, `tvLicences`, `receipts`, `households`). The stand-in's `licensed(householdId, licence)` plays a pingback.
- **A test helper's default parameter swallows an explicit `undefined`:** use a named sentinel. **VNode walks miss element props:** a ListRow's `badges` is a prop.
- **The fake store in e2e:** `FAKE_STORE_PRICES`; a mode by `page.goto('/?…&store=cancel|fail|none')` after onboarding; `&store=paymentwall` for Paymentwall's store with the fake SDK (`servePaymentwall` before the first load).
- **The household before the buy;** one ask per run (`household`/`purchase`/`voucher`).
- **platform-browser never reaches a TV bundle;** TV-side files with new API names need the per-file probe (`tools/build/src/zz-polyfill-probe.ts`, deleted after; transformSync with bundle.ts's preset).
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`; tests read them through `ENGLISH`. Arabic TV strings hold no Latin letters (no brand names in Latin).
- **`gh run view --log-failed` printed nothing:** use `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **Two TVs in one e2e** (`e2e/two-tvs.ts`); keep the stand-in's `next` at `null` while a TV onboards.
- **Mutation:** equivalent mutants named; a comment-only control first in an e2e group; check each kill failed a test (parse the log with `ast`).
- **Pinned lists:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `tools/engines/src/pairing.test.ts`; a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`. Run `pnpm typecheck` after the LAST source change.
- **A background full `pnpm test` gets reaped:** in the foreground, `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider --maxWorkers=3`.
- **`e2e:web` specs** are listed in both Playwright configs; `front.forwarded`/`received` include the CORS preflight: filter by method.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, `new URLSearchParams`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~25 s before the next git call.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59, an artifact upload's ECONNRESET.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped (memory).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets. Paymentwall's SDK and its test keys never go in the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 240's small calls** (reversible until step 34; RELAY 75a2's "Refined in leg 240"): the `Store` union by `id`; a `null` shelf country for Paymentwall; the adapter's time limits (20 s load, 30 s show, 300 ms keyup); 12 checks 5 s apart, then "Check again"; the wait ended by the licence from any check; the Arabic-only English line; no brand name in the wait's lines (Arabic strings take no Latin letters); prices written by `Intl` in English (`$19.99`, `AED 73.49`); Paymentwall's stylesheets on only while its form is open.
- **Leg 239's calls stand** (the floor as code constants: pass US$5, lifetime US$15; the price checked after the unknown household or product; test pingbacks for a real household held to it; 400 `price`; the hex `uid` with the base64url id still taken). Omar's "2" (Paymentwall's Smart TV SDK) is in RELAY 75a and ADR-016.
- **Earlier legs' calls stand** (74b: a voucher thanks only when its answer is a licence; `restore()` belongs to 76a. 74a3: Buy opens with no store and takes vouchers; a receipt the server didn't take kept with "Try again". 74a2/74a1: a purchase and a voucher as licence runs, the household by a create before the buy, `Platform.store` optional, the English part in `en-licence.ts`).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **For 76a:** the Samsung store reads the TV's country and passes the household id as `OrderCustomID`; its `restore()` gives unapplied invoices. It is a `ReceiptStore` (its shelf must name the country).
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 98% (489.0 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever. webOS main.js is 476.9 KB.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
2. **75a2a, press these keys** (or `pnpm exec playwright test e2e/licence-paymentwall.spec.ts --headed --workers=1`, a fake of Paymentwall's screens drawn as a white box at the top right): Settings › Licence › "Buy a licence": the two offers at `$19.99` and `$49.99` (in Arabic, the line «شاشات الدفع باللغة الإنجليزية.» under them); OK on Lifetime: Paymentwall's form opens and the arrows don't move Lablo's focus; OK pays, OK closes: "Confirming your payment…" with Close only; once the licence comes: your Lablo code, then the thanks. Back in the form: back on the offer. A pass whose licence is late: "Your payment hasn't reached Lablo yet…", "Check again". **Native read (Arabic):** the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
3. **75a1 (server only):** ADR-016's "Amended in step 75a1", runbook web.md step 8 (the custom pingback parameter `REVENUE_PAYMENT`; and now the TV's project key in `tv-defines.config.ts`), config.md's "The LG's lock rule". Are the floors right (a purchase under US$5 for a pass or US$15 for lifetime is refused)?
4. **74b, a store reviewer's two codes** (or `e2e/licence-reviewer.spec.ts --headed --workers=1`); the reinstall and refund (`e2e/licence-reinstall.spec.ts --headed --workers=1`).
5. **74a3:** `e2e/licence-buy.spec.ts --headed --workers=1`; native read of the 24 strings after `'lock.have'` in `ar.ts`.
6. **74a1:** Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
7. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
8. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
9. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
10. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
11. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
12. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs, a reinstall keeping the licence;
    - on the LG with Paymentwall's sandbox (75b): its real screens beside Lablo's keys, Back, its styles, the wait;
    - a typed Lablo code's scrypt time on each TV.
13. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - Paymentwall: the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3, the products `LABLO_PASS_1Y` and `LABLO_LIFETIME` with prices per region, the custom pingback parameter `REVENUE_PAYMENT`, Evaluation Mode for the sandbox; **the same public project key in `tv-defines.config.ts`'s `PAYMENTWALL_PROJECT_KEY`** (committed; the secret key stays on Vercel);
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
- **Ninety-five CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): as in `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidate 94 (leg 239):** never sign live calls to a vendor with keys published in its SDK tests or docs (the classifier refuses them); settle vendor questions from the docs and public files, and ask the vendor or Omar for the rest.
  - **Candidate 95 (leg 240):** never load a vendor's script in tests: e2e serve a fake for its exact address (`page.route`) and assert nothing else of the vendor's or of Google's was fetched; a vendor's code that runs in the TV app keeps its stylesheets and key handlers on only while its own screens are open.
