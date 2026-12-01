# Lablo IPTV: relay leg 240 opening prompt (written by leg 239, 2026-12-01)

You are leg 240 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–238** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73, 74. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 745 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 239 (this one): 75a refined, Omar's choice taken, 75a split, 75a1 built, mutated and merged.**
  - **The `email` question:** Paymentwall's docs mark the signed widget's `email` "_required_", and no page says what happens without it. A live check with the public test keys from Paymentwall's SDK tests was **refused by the auto-mode classifier** (not retried). The leg stopped as needs-you.
  - **Omar chose "2": Paymentwall's own TV payment screens (its Smart TV SDK, `pwsmart.1.4.js`).** It takes no email, but it is English only (its Arabic file 404s), runs inside our app, and sends the price from the TV unsigned. ADR-016's server-signed `POST /v1/licence/payment` is dropped.
  - **75a split:** 75a1 (server) and 75a2 (TV). RELAY 75a has both plans and 75a2's "Facts for building it".
  - **75a1, merged as `fb97eaa` (PR #275, 9/9 on the first run):**
    - the pingback takes a 64-character lowercase hex `uid` (the household id's 32 bytes; `pingbackHouseholdId`), and still a 43-character id;
    - a purchase (type 0) needs `REVENUE_PAYMENT` (Paymentwall's custom pingback parameter, "End-user payment in USD") at or above `PAYMENTWALL_FLOOR_USD` (pass 5, lifetime 15), else 400 `bad_request` logged `price`, nothing written. It is checked after the unknown household/product (a test pingback for an unknown household still answers `OK`); a test pingback for a real household is held to it; a refund needs none;
    - docs: ADR-016 "Amended in step 75a1" and §G "Built in step 75a1"; architecture.md "Built in step 75a1"; runbook web.md's Paymentwall setup (add `REVENUE_PAYMENT` to the project's custom pingback parameters) and "The licence routes"; config.md "The LG's lock rule" (add only once LG answers).
  - **Gates:** typecheck, lint, unit (rest) 12,648, `test:web` 290, `apps/web/e2e/licence.spec.ts` 4/4 on `e2e:web`; mutation `artifacts/mutate75a1.py` 13/13 unit and 7/7 web, each by a failing test.
  - No TV code changed, no schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 3, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 75a** (grep `75a2. \*\*The TV`): Omar's choice, 75a1's plan (done), **75a2's plan and its "Facts for building it"**; the last progress rows (238, 239).
2. **For 75a2:**
   - platform-api's `Store` (`packages/platform-api/src/index.ts`: `StoreBuy`, `StoreId`; `STORE_IDS` is pinned against protocol's `PURCHASE_STORES` by `test/store-products.test.ts`) and `packages/platform-browser/src/fake-store.ts` (the pattern);
   - `packages/platform-webos/src/index.ts` (`createWebosPlatform`, no `store` yet), `apps/tv/src/platform.ts` (picks the adapter by `__PLATFORM__`), `tv-defines.config.ts` (`PRODUCTION_API_BASE` is the model for a committed project-key constant), `tools/build/src/platform-files.ts` (`FOREIGN_MARKERS`);
   - licence.js's `apps/tv/src/licence/screens/buy.ts` (the order: a create, `host.id()`, `store.buy`, then `checkNow({purchase})`; phases `loading/ready/buying/unconfirmed`), `BuyScreens.tsx`, `buy.test.ts`, `licence-page.ts` (`LicenceSource.checkNow()`), `packages/ui/src/focus/remote.ts`;
   - e2e: `e2e/licence-buy.spec.ts` and `licence-buy-api.spec.ts` (the patterns), `e2e/text-fit.spec.ts`;
   - Paymentwall's SDK itself: fetch a copy into the job's tmp (`curl -s https://api.paymentwall.com/js/pwsmart/ver/pwsmart.1.4.js`), never into the repo; e2e must never load the real one (route it to a fake).
3. **Memory:** iptv-ui-test-gotchas (legs 228–238), iptv-tv-bundle-polyfills (main.js at 98%: new TV words go to licence.js), iptv-i18n-on-demand, iptv-store-build-test-copy, iptv-web-backend-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap, iptv-research-doc-method (leg 239's classifier note).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `f8e5fe7` (RELAY tick 75a1, row 239), `fb97eaa` (PR #275's merge = origin/main), `621a5ab`;
   - `origin/relay/iptv-20261101-214120` = `621a5ab` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 75a2, "The TV."** Refine first against the files above and write what changes into the step. If it looks bigger than one leg, split it (for example 75a2a: the store adapter and the Buy screen's wait, with the stand-in e2e; 75a2b: the `e2e:web` spec with a signed pingback) and say so in RELAY.
   - **platform-webos's store** (`paymentwall.ts`): load the SDK at the Buy screen's first opening; set `PWSmartGateway._googleAnalyticsWebPropertyId = false` before `init({key, brand: 'lgtv', lang: 'en', containerId})`; the shelf from `getProductDetails` per product; `buy` opens `showPaymentForm({productId, userId: <hex>, onExit})` after the OK key's keyup (or 300 ms); success answers "no receipt: the store tells the server", `onExit` cancelled, `onFailure` failed. No luna call (the ACG check stays empty).
   - **The type change:** a store that tells the server itself, for example `StoreBuy`'s `receipt: string | null` or a store flag. Keep `STORE_IDS`/`PURCHASE_STORES` as they are unless the purchase route needs it (Paymentwall never posts to `/v1/licence/purchase`).
   - **The Buy screen:** while Paymentwall's form is open, a hold screen of ours with no zones (Back and OK do nothing); after success, a waiting phase ("Confirming your payment…") that runs a plain `checkNow()` every 5 s for 60 s until the licence the purchase gives shows (lifetime: no end; a pass: a later end than before), then "Check again". In Arabic only, a line that Paymentwall's screens are in English. New words in `apps/tv/src/i18n/en-licence.ts` and `ar.ts` (never `en.ts`).
   - **The project key:** a committed constant (null until step 34: no store on the LG, so the Buy screen shows its "no store" line and takes vouchers); the desktop build wires the store with a test key for `?store=paymentwall`.
   - **Bundles:** `pwsmart` in the Tizen `FOREIGN_MARKERS`; the per-file polyfill probe for the new TV file; sizes in the progress row (webOS main.js was 473.4 KB).
   - **e2e** (en and ar): a fake `PWSmartGateway` routed for the SDK's URL (and its platform file and CSS); no request to `google-analytics.com`; success, cancel, a slow licence and "Check again" on the stand-in; on `e2e:web` (front block `10.247.x.y`, listed in both Playwright configs) the test sends a signed type 0 pingback with the hex `uid` and `REVENUE_PAYMENT`, and the TV's check answers lifetime. Text-fit for the new lines at both text sizes.
   - Tests first; mutation with the hand list written before the run; `pnpm typecheck` after the last source change.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `fb97eaa..HEAD` (grep the diff; the "rotate the lionz password" reminder holds no password);
   - make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`;
   - wait ~30 s, then **confirm `gh pr checks N --json bucket --jq length` says 9**;
   - wait for CI with **bounded foreground loops** (`for i in $(seq 1 11); do <pending and fail counts>; break when pending=0 or fail>0; timeout 45 tail -f /dev/null; done`, about 9 minutes per call); PR #275 took about 19 minutes;
   - green: `gh pr merge N --merge`, then private at once; red: private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`), and a known flake gets `gh run rerun <id> --failed` (public again);
   - then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `f8e5fe7`, `fb97eaa` (= origin/main), `621a5ab` (= origin/relay), `b13789e`, `110bee7`. The two after `fb97eaa` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 239 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `dist/` (leg 238's `build:tv`; no TV code changed since), `.cache/*`;
  - `apps/web/.next`: built from 75a1's final source (the web mutants ran vitest only, never a build);
  - in `artifacts/`: `mutate75a1.py`, `mutate75a1-unit.log`, `mutate75a1-web.log`, `typecheck75a1.log`, `lint75a1.log`, `unit75a1-rest.log`, `testweb75a1.log`, `buildweb75a1.log`, `e2eweb75a1.log`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 75a1, by CI 9/9 (PR #275), mutation 20/20 and the local gates above: the hex `uid`'s purchase and refund, the floor and malformed prices refused with nothing written, refunds without a price, against Postgres and through the real server (`apps/web/e2e/licence.spec.ts`);
  - 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #274–#267) and mutation.
- **Not verified:**
  - **Paymentwall for real** (75b, needs Omar's account): a real pingback carrying `REVENUE_PAYMENT`; whether Paymentwall holds a registered product to its dashboard price when the TV sends another amount (a sandbox purchase with a tampered amount); whether the widget would have worked without `email` (moot after Omar's choice); the Smart TV SDK on the LG; a refund's `ref`;
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`); a `lock` code on the real API through the screen;
  - the Buy screen and vouchers on a real TV; the store's `restore()` (76a); licence.js from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - on the real TVs: licence.js's English words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch, the voucher and Buy;
  - earlier legs' lists: the lock card, the webOS Back from it, and "Watch" from My teams under the lock, on the TVs or the Chromium 68 walk; the native read of the Arabic strings; Samsung's open questions (71c1/71c2), the 503s and `browser`/`fake` refusals on Vercel; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys** (Paymentwall's SDK test project), though leg 220 made one. Don't retry or work around it: use the docs and public files read as files, and send what stays open to the vendor or Omar.
- **Paymentwall's Smart TV SDK** (all in RELAY 75a2's facts): it loads Google Analytics unless `_googleAnalyticsWebPropertyId` is set to `false` before `init`; its LG file swaps `document.body.onkeydown/onkeyup` (arrows on keydown, OK and Back 461 on keyup); it fetches its platform file, two CSS files and its English `lang` file from `api.paymentwall.com`; `init-session` sends `amount`/`currencyCode` unsigned; `userId` is written into a `new Function` string, so keep it hex.
- **`apps/web/e2e/licence.spec.ts` sends its own pingbacks** (on `e2e:web`: `pnpm exec playwright test -c playwright.web.config.ts apps/web/e2e/licence.spec.ts` after `pnpm build:web`): a new required pingback field reaches it too.
- **CI on a server-only change:** `engines` and `media` show "skipping" and count among the 9; PR #275 took about 19 minutes.
- **A needs-you question as a numbered list with What happens/Pros/Cons** got a one-character answer ("2") in the same tab; the leg then went on interactively.

**Leg 238 (74b), still true:**
- **A voucher run that worked may give no licence:** a reviewer's `lock` code answers `locked`/`exempt`/`trial`; read `status.state` before thanking. The stand-in's `voucher(code, 'lock')`.
- **A reinstall in e2e:** `?device=<unique>`, `uploadBackup()`, the gallery-page `wipe()`, `page.goto` with the same query.
- **On `e2e:web`, `page.unroute(CHECK)`** lets the real server answer: `licensed` for a TV seated in a household with a licence, else `exempt`. Front blocks 10.248–10.254 are used: **the next spec takes `10.247.x.y`**.
- **A web mutant leaves `apps/web/.next` built with it:** run it last and `pnpm build:web` again before any other `e2e:web` run.
- **Background CI pollers get reaped for memory:** bounded foreground loops; foreground `sleep` is blocked, `timeout N tail -f /dev/null` isn't.
- **`sed` with a `/` inside the pattern silently changed nothing:** patch with a python script (`python -I -X utf8 -`, `newline=""`), and grep after.

**Leg 237 (74a3) and earlier, still true:**
- **"Buy a licence" sits before "Close"** on the page for a trial, a lock or a pass; after a purchase the page keeps its focus index.
- **The stand-in's request log and answers persist across tests in one Playwright worker:** reset them in `afterEach` (`requests.length = 0`, `purchase`, `redeem`, `vouchers`, `tvLicences`, `receipts`, `households`).
- **A test helper's default parameter swallows an explicit `undefined`:** use a named sentinel. **VNode walks miss element props:** a ListRow's `badges` is a prop.
- **The fake store in e2e:** `FAKE_STORE_PRICES`; a mode by `page.goto('/?…&store=cancel|fail|none')` after onboarding.
- **The household before the buy;** one ask per run (`household`/`purchase`/`voucher`).
- **The CI poller's empty case:** confirm 9 checks first.
- **platform-browser never reaches a TV bundle;** TV-side files with new API names need the per-file probe (`tools/build/src/zz-polyfill-probe.ts`, deleted after).
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`; tests read them through `ENGLISH`.
- **`gh run view --log-failed` printed nothing:** use `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **The real server's bundled config has `licence.rules: []`:** on `e2e:web` every unlicensed TV is `exempt`.
- **Two TVs in one e2e** (`e2e/two-tvs.ts`); keep the stand-in's `next` at `null` while a TV onboards.
- **Mutation:** equivalent mutants named; a comment-only control first in an e2e group; check each kill failed a test.
- **Pinned lists:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `tools/engines/src/pairing.test.ts`. Run `pnpm typecheck` after the LAST source change.
- **A background full `pnpm test` gets reaped:** in the foreground, `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider --maxWorkers=3`.
- **`e2e:web` specs** are listed in both Playwright configs; `front.forwarded`/`received` include the CORS preflight: filter by method.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; Arabic TV catalog strings hold no Latin letters; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; no CSS `min()`/`max()` in main.js.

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
- **Omar's decision this leg:** LG payments through Paymentwall's own TV screens (the Smart TV SDK), "2", 2026-12-01. Recorded in RELAY 75a and ADR-016.
- **Leg 239's small calls** (reversible until step 34; RELAY 75a1): the floor as code constants (pass US$5, lifetime US$15, far below any real price; a backstop, since Paymentwall's own enforcement is 75b's question); the price checked after the unknown household or product; test pingbacks for a real household held to it; 400 (`price`) so Paymentwall resends; the hex `uid` with the base64url id still taken.
- **Earlier legs' calls stand** (74b: a voucher thanks only when its answer is a licence; `restore()` belongs to 76a. 74a3: Buy opens with no store and takes vouchers; a receipt the server didn't take kept with "Try again". 74a2/74a1: a purchase and a voucher as licence runs, the household by a create before the buy, `Platform.store` optional, the English part in `en-licence.ts`).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **For 76a:** the Samsung store reads the TV's country and passes the household id as `OrderCustomID`; its `restore()` gives unapplied invoices.
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 98% (489.0 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever. The Paymentwall store reaches the webOS main.js only (473.4 KB).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?". **The Samsung Partner application was due 1 Dec.**
2. **75a1 (server only, nothing to press):** read ADR-016's "Amended in step 75a1", runbook web.md step 8 (Paymentwall's settings now include the custom pingback parameter `REVENUE_PAYMENT`: without it every LG purchase is refused) and config.md's "The LG's lock rule". Are the floors right (a purchase under US$5 for a pass or US$15 for lifetime is refused)?
3. **74b, a store reviewer's two codes** (or `pnpm exec playwright test e2e/licence-reviewer.spec.ts --headed --workers=1`); the reinstall and refund (`e2e/licence-reinstall.spec.ts --headed --workers=1`).
4. **74a3, press these keys** (or `e2e/licence-buy.spec.ts --headed --workers=1`): Settings › Licence: "Buy a licence" before "Close"; the two offers, 5 TVs, the 14-day refund; Lifetime: "Your Lablo code", then "Lifetime licence" and the thanks; "I have a voucher" with `K7Q2`: the length line; `&store=none`: "This TV's store doesn't sell Lablo here…". **Native read (Arabic):** the 24 strings after `'lock.have'` in `apps/tv/src/i18n/ar.ts`.
5. **74a1:** Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
6. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
7. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
8. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
9. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
10. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
11. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs, a reinstall keeping the licence;
    - a typed Lablo code's scrypt time on each TV.
12. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - Paymentwall: the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3, the products `LABLO_PASS_1Y` and `LABLO_LIFETIME` with prices per region, **the custom pingback parameter `REVENUE_PAYMENT`**, Evaluation Mode for the sandbox;
    - **the production config's `licence.tokenKeys` = `LABLO_LICENCE_KEY`'s public key** (runbook config.md "The licence block");
    - he puts the values in Vercel and a gitignored `.env` himself.
- **At the LG TV:** turn on Dev Mode's "Remain Session". **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, the licence's per-TV id and its consent wording, and **on the LG, Paymentwall's own payment screens and script** (they take the card details and the buyer's email, never Lablo);
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Ninety-four CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidates 88–93** (legs 233–238): as in `git show 110bee7:HANDOVER.md` (grep "Candidate").
  - **Candidate 94 (leg 239):** never sign live calls to a vendor with keys published in its SDK tests or docs (the classifier refuses them); settle vendor questions from the docs and public files, and ask the vendor or Omar for the rest.
