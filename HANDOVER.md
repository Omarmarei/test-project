# Lablo IPTV: relay leg 242 opening prompt (written by leg 241, 2026-12-01)

You are leg 242 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–240** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 750 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 241 (this one): 75a2b built, mutated and merged as `be7b7be` (PR #277, 9/9 on the first run, about 18 minutes); 75a2 and 75a ticked.**
  - `e2e/licence-paymentwall-api.spec.ts` (`e2e:web`, front block `10.247.x.y`, listed in both Playwright configs), en and ar: the TV on Paymentwall's store (`?store=paymentwall`, the fake SDK) makes its household on the real route and opens the form with `LABLO_LIFETIME` and the household id's hex. The test plays Paymentwall's server: signed (v3) type 0 pingbacks sent with Node `fetch` straight to the API, carrying the form's own `userId` and `productId` as `uid` and `goodsid`.
  - Once paid, `page.unroute(CHECK)` lets the TV's checks reach the real server (`exempt` while the household has no licence; the Buy screen stays `confirming`). Under lifetime's floor (`REVENUE_PAYMENT` 9.99, above the pass's 5): 400, nothing written, the TV still waits. 49.99: `OK`, the household's lifetime row (`store` paymentwall, the `ref`'s hash), and the next check ends the wait: the code the create made, the page's lifetime and thanks. No purchase post, no Google request, only the SDK and its stylesheet from Paymentwall, no plaintext code or key.
  - **Gates:** typecheck, lint; `e2e:web` the new spec 2/2 and `licence-buy-api`/`licence-reinstall-api` 4/4; mutation `artifacts/mutate75a2b.py` (written first): a comment-only control passed on each side, 8/8 killed by failing assertions (TV through vite: the base64url `userId`, lifetime's form naming the pass, lifetime never ending the wait, no check in the wait; server, each built with `build:web`: the hex `uid` unread, no floor, lifetime at the pass's floor, the row's store). `apps/web/.next` rebuilt clean after.
  - **No source change** (sizes unchanged: main.js Tizen 489.0 KB, webOS 476.9; licence.js 50.1 of 200). Docs: architecture.md "Built in step 75a2b". No schema change, no migration, nothing in production. **The repo is PRIVATE.**
  - **76a looked at, not refined:** the Samsung answers haven't come (`docs/store/payments-questions.md`'s Answers section is empty). 76a doesn't need them to build (below), but it needs a careful read of Samsung's Billing API reference first, so it is leg 242's.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions"; the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 76** (grep `76a. \*\*The adapter`): 76a and 76b; 74a's refinement of the `Store` types (grep `Store\` in platform-api`, around line 2321) and 75a2's "Refined in leg 240" (`ReceiptStore` vs `PingbackStore`); the last progress rows (240, 241).
2. **For 76a:**
   - `docs/research/04-store-server-apis.md` (Samsung's §1–§7: invoice verify/apply/list, §4 "Security key / CheckValue", the staging host `sbox-checkoutapi…` from Samsung's sample, the custom ID: FAQ Q15 "If you have a Unique ID, use it");
   - `docs/store/payments-questions.md` (Samsung Q1–Q6, still unanswered);
   - the server's Samsung side from 71c1: `apps/web/src/server/stores/samsung-dpi.ts`, `products.ts`, the purchase route and `licence.ts`'s purchase path; ADR-016;
   - the TV side: `packages/platform-api` (`Store`, `ReceiptStore`, `StoreShelf`, `StorePaid`), the fake store in platform-browser, `packages/platform-tizen/src/index.ts` and `device.ts`, `platforms/tizen/config.xml`, `tools/build/src/platform-files.ts` (`FOREIGN_MARKERS`), apps/tv's `buy.ts` (the receipt path: `shelved`, `post`, `pending`, "Try again");
   - leg 240's `packages/platform-webos/src/paymentwall.ts` and `e2e/fake-pwsmart.ts`: the pattern for a vendor adapter (logic apart from DOM, a fake on its exact address).
3. **Memory:** iptv-ui-test-gotchas (legs 228–241), iptv-web-backend-gotchas, mutation-script-windows, iptv-research-doc-method (leg 239: never sign live calls with a vendor's published test keys), iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-tv-bundle-polyfills, iptv-store-build-test-copy.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `8292233` (RELAY tick 75a2b, row 241), `be7b7be` (PR #277's merge = origin/main), `c5ab60e`;
   - `origin/relay/iptv-20261101-214120` = `c5ab60e` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 76a, Samsung Checkout's adapter: refine first** (Standard done: write what the refinement changed into RELAY 76a; split it if it won't fit one leg, as 75a was split):
   - **Read Samsung's Billing API reference and purchase guide** for the exact `webapis.billing` surface (`getProductsList`, `buyItem`, `getUserPurchaseList`, `getServiceCountryAvailability` if it exists, their parameters, callbacks and answer shapes) and how the TV reads its country (Samsung says the country "must be retrieved from the TV": check whether it is `webapis.productinfo`'s service-country key). Use the web-fetch agent with verbatim quotes and URLs (memory iptv-research-doc-method); no live calls signed with anyone's keys.
   - **The design question to settle first: the DPI security key.** Samsung's samples compute `CheckValue` (HMAC-SHA256, Base64, over concatenated parameters) on the TV with the DPI security key; the key must never ship in the TV app (publish-safe repo, and anyone could extract it). If `getProductsList`/`getUserPurchaseList` need a `CheckValue`, the server makes it (a small route, or the server reads the products itself), or the shelf comes from elsewhere. Write the choice and why into RELAY 76a; if it is a real trade-off with no safe default, it is a needs-you question for Omar (numbered options).
   - **What doesn't wait for Samsung's answers:** the custom ID is the household id (FAQ Q15 allows our own ID; Q6 asks to confirm); `sso.partner`, `productinfo` and `billing` go only in a Partner build (a build flag and a second `config.xml`, per RELAY 76a), so the Public Seller build never declares them (Q1); the staging host is the sample's `sbox-checkoutapi…` (Q5). Each stays reversible until the answers come.
   - **Then build** (if the refinement fits): a `ReceiptStore` (`id` `samsung`) in platform-tizen, its logic apart from the `webapis` calls (unit-tested with a fake `webapis.billing`), its shelf naming the TV's country, `buy` answering a receipt (the invoice id) the TV posts to `/v1/licence/purchase`, `restore()` giving unapplied invoices; `pnpm typecheck` after the last change; an e2e with a fake `webapis.billing` on the desktop (`?store=samsung`, like `?store=paymentwall`); the per-file polyfill probe and sizes (main.js is at 98%: the store may need to load lazily with licence.js).
   - If refining shows 76a can't be built without Samsung's answers or Omar's call, say so in RELAY and the handover, and take the next step that needs neither a TV nor Omar (look down the phases: 77's relay, 78+).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race): secrets scan of `be7b7be..HEAD`; public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`; wait ~30 s and **confirm `gh pr checks N --json bucket --jq length` says 9**; bounded foreground loops (`for i in $(seq 1 11); do …; timeout 45 tail -f /dev/null; done`, about 9 minutes per call; end the call with `; true` so the last timeout's 124 doesn't read as a failure); green: `gh pr merge N --merge`, then private at once; red: private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`), a known flake gets `gh run rerun <id> --failed` (public again). Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `8292233`, `be7b7be` (= origin/main), `c5ab60e` (= origin/relay), `032dda6`, `5731cc4`, `cc07438`. The two after `be7b7be` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 241 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: leg 240's `build:tv` (75a2a's source = today's TV source);
  - `apps/web/.next`: rebuilt clean after this leg's web mutants (today's source);
  - in `artifacts/`: `mutate75a2b.py`, `mutate75a2b-tv.log`, `-web1.log`, `-web2.log`, `mutate75a2b-out/` (each mutant's whole output), `buildweb75a2b.log`, `buildweb75a2b-after.log`, `typecheck75a2b.log`, `lint75a2b.log`, `e2e75a2b-api.log`, `e2e75a2b-web.log`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 75a2b, by CI 9/9 (PR #277), mutation 8/8 and the local gates: the LG's purchase chain on the real server with a fake SDK (the hex `uid`, the product id, the floor, the row, the wait ended by the real check);
  - 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #276–#267) and mutation.
- **Not verified:**
  - **Paymentwall's real SDK anywhere** (75b, needs Omar's account and the LG): its screens, its `NetCast.js` keys beside the app's navigator on the LG, its `history.pushState`/`history.back()`, its CSS while open, `getProductDetails`'s real answer shape and price per country, a real pingback carrying `REVENUE_PAYMENT`, whether Paymentwall holds a product to its dashboard price when the TV sends another amount, a refund's `ref`;
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`); a `lock` code on the real API through the screen;
  - the Buy screen and vouchers on a real TV; Samsung's store (76a); licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - on the real TVs: licence.js's English words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch, the voucher and Buy;
  - earlier legs' lists: the lock card, the webOS Back from it, and "Watch" from My teams under the lock, on the TVs or the Chromium 68 walk; the native read of the Arabic strings; Samsung's open questions (71c1/71c2), the 503s and `browser`/`fake` refusals on Vercel; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **A pingback store on `e2e:web`:** the test plays the vendor's server with Node `fetch` straight to the API (`x-forwarded-for` settable), sending back what the fake SDK recorded (`paymentwallRecord(page).forms`), so a TV-side id bug reaches the server. The household id is in the front's `received` household POST body. **Front block 10.247 is now used: the next `-api` spec takes `10.246.x.y`.**
- **`page.unroute(CHECK)` mid-wait** makes the TV `exempt` (no locking rule); the Buy screen stays `confirming` and still ends on a licensed check.
- **Mutation runner:** keep each mutant's output and grep Playwright's `    > NNN |` line for where it failed; a comment-only control per side (vite for TV code, `cmd /c "pnpm build:web && …"` for server code; `build:web` ~7 s warm). A mutant in a shared id map dies where the map is first read (the offers' prices), still a real kill.
- **`sed -i` on a line holding a regex literal** matched nothing and said nothing: use Edit, and check `git diff --stat` after any sed.
- **A `cd` inside a Bash call moves the session's directory** for later calls: use absolute paths.

**Leg 240 (75a2a), still true:**
- **Paymentwall's SDK, read as files:** leaving the card window calls `onClose` (the `onExit` callback, then `history.back()` on webOS UAs) **and then** the failure callback with code 1000; success comes at "Transaction Complete", before the form closes; "Product is not found" (1001) leaves the preloader and its key handlers up; `initSession` with an empty answer hangs the preloader for ever (Back does nothing); `getProductDetails` throws inside its XHR callback on a network error, so its callbacks never come; `pwsmart.css` has global `html, body` and `input` rules (`!important`).
- **`new URLSearchParams(...)` in a main-bundled TV file** pulls three core-js modules into every main.js (per file, even in a dropped branch): a regex on `location.search` instead.
- **Chromium fetches a stylesheet again when its `<link>` is re-enabled:** count distinct URLs.
- **A test helper `settle()` on real `setTimeout` hangs under fake timers:** check `vi.isFakeTimers()`. **An async store method awaiting a loaded SDK** registers listeners a microtask later: flush first.
- **e2e mutants killed in ~9 s with a warm dev server can be real:** reproduce one alone.
- **Patch scripts through a Bash heredoc break on nested quotes:** write them with the Write tool.

**Leg 239 (75a1), still true:**
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys.** Don't retry or work around it.
- **`apps/web/e2e/licence.spec.ts` sends its own pingbacks:** a new required pingback field reaches it and `e2e/licence-paymentwall-api.spec.ts`.
- **CI on a server-only change:** `engines` and `media` show "skipping" and count among the 9.

**Leg 238 (74b) and earlier, still true:**
- **A voucher run that worked may give no licence:** read `status.state` before thanking.
- **A reinstall in e2e:** `?device=<unique>`, `uploadBackup()`, the gallery-page `wipe()`, `page.goto` with the same query.
- **A web mutant leaves `apps/web/.next` built with it:** run it last and `pnpm build:web` again.
- **Background CI pollers get reaped for memory:** bounded foreground loops; foreground `sleep` is blocked, `timeout N tail -f /dev/null` isn't.
- **"Buy a licence" sits before "Close"** for a trial, a lock or a pass; after a purchase the page keeps its focus index.
- **The stand-in's request log and answers persist across tests in one Playwright worker:** reset them in `afterEach`. The stand-in's `licensed(householdId, licence)` plays a pingback.
- **A default parameter swallows an explicit `undefined`:** use a named sentinel. **VNode walks miss element props:** a ListRow's `badges` is a prop.
- **The fake store in e2e:** `FAKE_STORE_PRICES`; `&store=cancel|fail|none` after onboarding; `&store=paymentwall` with `servePaymentwall` before the first load.
- **The household before the buy;** one ask per run (`household`/`purchase`/`voucher`).
- **platform-browser never reaches a TV bundle;** TV-side files with new API names need the per-file probe (`tools/build/src/zz-polyfill-probe.ts`, deleted after; transformSync with bundle.ts's preset).
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`. Arabic TV strings hold no Latin letters.
- **`gh run view --log-failed` printed nothing:** use `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **Mutation:** equivalent mutants named; a comment-only control first; check each kill failed a test.
- **Pinned lists:** a new licence.js screen joins `licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `pairing.test.ts`; a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`. Run `pnpm typecheck` after the LAST source change.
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
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets. Vendors' SDKs and their test keys never go in the repo; **Samsung's DPI security key never goes in the TV app or the repo**.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 240's small calls** (reversible until step 34; RELAY 75a2's "Refined in leg 240"): the `Store` union by `id`; a `null` shelf country for Paymentwall; the adapter's time limits (20 s load, 30 s show, 300 ms keyup); 12 checks 5 s apart, then "Check again"; the wait ended by the licence from any check; the Arabic-only English line; no brand name in the wait's lines; prices written by `Intl` in English; Paymentwall's stylesheets on only while its form is open.
- **Leg 239's calls stand** (the floor as code constants: pass US$5, lifetime US$15; the price checked after the unknown household or product; 400 `price`; the hex `uid` with the base64url id still taken). Omar's "2" (Paymentwall's Smart TV SDK) is in RELAY 75a and ADR-016.
- **Earlier legs' calls stand** (74b: a voucher thanks only when its answer is a licence; `restore()` belongs to 76a. 74a3: Buy opens with no store and takes vouchers; a receipt the server didn't take kept with "Try again". 74a2/74a1: a purchase and a voucher as licence runs, the household by a create before the buy, `Platform.store` optional).
- **For 76a:** the Samsung store reads the TV's country and passes the household id as `OrderCustomID`; its `restore()` gives unapplied invoices; it is a `ReceiptStore` (its shelf must name the country). **Open:** where the `CheckValue` comes from without the DPI key on the TV (step 3 above).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **The store tickets** (`docs/store/payments-questions.md`): unanswered; their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; step 75 is open for 75b.
- **main.js at 98% (489.0 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever; a Samsung store may belong in licence.js.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?" and "Must `getProductsList`'s CheckValue be made with the DPI security key on the TV, or may our server make it?". **The Samsung Partner application was due 1 Dec.**
2. **75a2b (nothing to press):** `pnpm exec playwright test -c playwright.web.config.ts e2e/licence-paymentwall-api.spec.ts --headed --workers=1` after `pnpm build:web` (needs the local database): the LG's purchase on the real server, Paymentwall's form drawn as a white box at the top right.
3. **75a2a, press these keys** (or `pnpm exec playwright test e2e/licence-paymentwall.spec.ts --headed --workers=1`): Settings › Licence › "Buy a licence": the two offers at `$19.99` and `$49.99` (in Arabic, the line «شاشات الدفع باللغة الإنجليزية.» under them); OK on Lifetime: Paymentwall's form opens and the arrows don't move Lablo's focus; OK pays, OK closes: "Confirming your payment…" with Close only; once the licence comes: your Lablo code, then the thanks. Back in the form: back on the offer. A pass whose licence is late: "Your payment hasn't reached Lablo yet…", "Check again". **Native read (Arabic):** the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
4. **75a1 (server only):** ADR-016's "Amended in step 75a1", runbook web.md step 8, config.md's "The LG's lock rule". Are the floors right (a purchase under US$5 for a pass or US$15 for lifetime is refused)?
5. **74b:** `e2e/licence-reviewer.spec.ts` and `e2e/licence-reinstall.spec.ts` (`--headed --workers=1`).
6. **74a3:** `e2e/licence-buy.spec.ts --headed --workers=1`; native read of the 24 strings after `'lock.have'` in `ar.ts`.
7. **74a1:** Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
8. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
9. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
10. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
11. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
12. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
13. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs, a reinstall keeping the licence;
    - on the LG with Paymentwall's sandbox (75b): its real screens beside Lablo's keys, Back, its styles, the wait;
    - a typed Lablo code's scrypt time on each TV.
14. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
- **Ninety-six CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): as in `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidate 94 (leg 239):** never sign live calls to a vendor with keys published in its SDK tests or docs; settle vendor questions from the docs and public files, and ask the vendor or Omar for the rest.
  - **Candidate 95 (leg 240):** never load a vendor's script in tests: e2e serve a fake for its exact address and assert nothing else of the vendor's or of Google's was fetched; a vendor's code in the TV app keeps its stylesheets and key handlers on only while its own screens are open.
  - **Candidate 96 (leg 241):** when a vendor tells our server about a purchase itself (a pingback), the e2e plays the vendor's server with exactly what the TV gave the vendor's form (ids, product), signed as the vendor signs, so a TV-side id bug fails at the server.
