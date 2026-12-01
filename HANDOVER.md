# Lablo IPTV: relay leg 245 opening prompt (written by leg 244, 2026-12-01)

You are leg 245 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–243** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70–74, 75a1, 75a2a, 75a2b, 76a1, 76a2. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 775 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 244 (this one): 76a3 refined, built, mutated and merged as `3542c9f` (PR #280, 9/9 on the first run, about 19 minutes). 76a is closed (76a1–76a3).**
  - **The refinement** (RELAY 76a3's "Refined in leg 244"): a fake `webapis` by `addInitScript`; the stand-in's key route; **a second `next start` with Samsung's made-up env for `e2e:web`**, because on the main e2e server Samsung's env would make apps/web/e2e/licence.spec.ts's Samsung purchase call Samsung's real staging host.
  - **Built** (architecture.md "Built in step 76a3"; no app source change, so no size change):
    - `e2e/fake-samsung-billing.ts`: `productinfo.getSystemConfig` (the country as set), `getProductsList` by country (US dollars, SA riyals; our two items and one not ours), `buyItem` (`success`, `no-invoice`, `cancel`, `fail`; a paid one listed unapplied under its `OrderCustomID`), `getUserPurchaseList` in pages of the test's size. Records every call's app id, country, page, CheckValue, zone and `paymentDetails`. Helpers: `installSamsungBilling`, `setSamsung`, `addInvoices`, `samsungInvoices`, `samsungRecord`, `samsungPriceText`.
    - The licence stand-in (`tools/engines/src/licence-stand-in.ts`): `POST /v1/licence/samsung` with `STAND_IN_SAMSUNG` (made-up key, app id `3201911000001`, `DEV`) and `samsungCheckValue`; `samsung = {status}` forces a status; 400 for inexact fields, 401 unknown TV (the ask doesn't register it) or other auth, 404 unknown household.
    - `e2e/licence-samsung.spec.ts` (stand-in, 5 tests): lifetime en (US) and ar (`sa`); cancel, failure, `SUCCESS` without an invoice id; the restore at opening (the post held by `page.route` to see "Completing your purchase…"); no shelf (`USA`, then a 503).
    - `e2e/licence-samsung-api.spec.ts` (`e2e:web`, front `10.246.x.y`, en and ar): on the second server (port 3102, `LABLO_WEB_E2E_SAMSUNG_PORT`, `E2E_SAMSUNG_ENV` in `apps/web/test/web-db.ts`): 401 → no shelf for a TV the server doesn't know; a pass voucher; the product list's CheckValue recomputed by the test; "Make a Lablo code"; the purchase list's per page; a page route aborts and counts any purchase post (0).
  - **Gates:** typecheck, lint; unit outside apps/tv 12,766 (apps/tv unchanged); e2e stand-in licence specs 17/17; `e2e:web` licence `-api` specs 19/19, phone licence 4/4 (its Samsung purchase still 503); mutation `artifacts/mutate76a3.py` 23/23 (stand-in 11, TV wiring 8, server 6), a passing control in each group, each kill by the expected assertion.
  - **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 77** (grep `77. \*\*The relay`), its "Refine first against" list and **77a**; then PLAN-2 §6.3;
   - the last progress rows (243, 244).
2. **For 77a** (the refine list in RELAY 77): ADR-005 and ADR-006 (`docs/adr/`), `packages/crypto/src/pairing.ts`, `packages/protocol/src/pairing.ts`, `apps/web/next.config.ts` (CSP), `eslint.config.js` (the boundaries and outbound rules), `apps/web/src/phone/`, `test/ci-changes.test.ts` (a new app must be listed), `.github/workflows/ci.yml` (the `changes` job's outputs and the path filters).
3. **Memory:** pnpm11-allowbuilds, smart-app-control-rollup, iptv-tools-test-gotchas, iptv-web-backend-gotchas, gh-pr-checks-watch-race, iptv-repo-public-lablo, mutation-script-windows, iptv-zod-protocol-gotchas, iptv-crypto-gotchas.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `f8e4163` (RELAY tick 76a3 and 76a, row 244), `3542c9f` (PR #280's merge = origin/main), `3177bf4`;
   - `origin/relay/iptv-20261101-214120` = `3177bf4` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device` or `sdb`.
3. **Step 77a, ADR-017 and `apps/relay`: refine first** (Standard done: write what the refinement changed into RELAY 77a; split it if it won't fit one leg). Starting points, not law:
   - **ADR-017:** a Cloudflare Worker with a Durable Object per room over WebSocket; frames are ciphertext only (77b seals them); random room ids with a time-to-live; rate limits; the worker imports only `@lablo/protocol` and `@lablo/crypto`. Say what the relay never sees (keys, plaintext) and how it compares with ADR-005/006's pairing (the pairing API is HTTP polling on Vercel; the relay is the live channel).
   - **The new app's touch list** (read before writing): the pnpm workspace, `test/ci-changes.test.ts`, the CI `changes` job and a new job (CI goes from 9 to 10 checks: update the "confirm N checks" step), the lint's boundaries (the relay may import only protocol and crypto), the outbound-network lint, `release:check`'s secrets scan if it lists apps, the root `typecheck`.
   - **Wrangler and workerd on this PC:** `workerd` has an install script (pnpm 11 refuses unlisted builds: `allowBuilds`, memory pnpm11-allowbuilds) and ships a native binary that Smart App Control may block (memory smart-app-control-rollup). Check both before designing the local test path; if `wrangler dev` can't run here, consider testing the Durable Object's logic as plain TypeScript (Miniflare or the worker's fetch handler with fake state) and say so in the refinement.
   - **No Cloudflare account or deploy** (step 34's). Nothing in production.
   - Tests first; mutation of the room logic (ttl, limits, ciphertext-only forwarding) with the hand list written first.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - Scan `3542c9f..HEAD` for secrets; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`.
   - Wait ~30 s and **confirm `gh pr checks N --json bucket --jq length`** (9 today; 10 if 77a adds a job).
   - Wait in bounded foreground loops (`for i in $(seq 1 12); do …; timeout 45 tail -f /dev/null; done; true`).
   - **Green:** `gh pr merge N --merge`, then private at once.
   - **Red:** wait for the run to end; read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]`). A known flake gets `gh run rerun <run> --failed` while still public. A real failure: private first, fix, then public again before the push.
   - Then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Commits, newest first: this handover's, `f8e4163`, `3542c9f` (= origin/main), `3177bf4` (= origin/relay), `2c025bb`, `6be3261`, `885c11d`.
  - The two after `3542c9f` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_test` is remade per `test:web`, `lablo_e2e` per `e2e:web`.
- **The relay run:** session 244 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`: leg 243's `build:tv` (flag off; today's TV source, unchanged by 76a3);
  - `apps/web/.next`: this leg's clean `build:web` (after the web mutants);
  - `artifacts/`: `mutate76a3.py`, `mutate76a3-out/`, `mutate76a3-*.log`, `e2e76a3-*.log`, `e2eweb76a3*.log`, `buildweb76a3*.log`, `typecheck76a3.log`, `lint76a3.log`, `unit76a3-rest.log`, screenshots `licence-samsung-*.png`, plus earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 76a3, by CI 9/9 (PR #280; the `web` job ran `licence-samsung-api` on the second server), mutation 23/23 and the local gates;
  - 76a2, 76a1, 75a2b, 75a2a, 75a1, 74b, 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #279–#267) and mutation.
- **Not verified:**
  - **The Samsung store on any TV** (76b needs Partner status, the DPI portal and the Samsung). Untested: whether Samsung accepts a server-made CheckValue (ticket Q7), `getSystemConfig`'s country format, page numbers as numbers, the real `payDetail` shape, whether `buyItem` needs `sso.partner`. The fake plays the reference's shapes, not Samsung's real answers.
  - **A Samsung purchase against the real server** (its verify and apply call Samsung's DPI: no e2e can reach it without a sandbox account);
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
- **`e2e:web` has three web servers now:** `next start` 3101 (no Samsung env), the TV's Vite 5393, and `next start` 3102 with `E2E_SAMSUNG_ENV` (only `licence-samsung-api` uses it). **Never post a Samsung purchase to 3102** (verify/apply would call Samsung's real staging host): abort `**/v1/licence/purchase` in the page.
- **On `e2e:web`, a household made by the real server leaves the TV `exempt`** (no locking rule), and an exempt TV has no "Buy a licence". Redeem a pass voucher first (`makeVoucher('pass')`, the CLI), so Buy stays (a pass can become lifetime). With the checks aborted, the server doesn't know the TV until a redeem or a create: its key route answers 401 before that.
- **The Buy screen's `data-count` is `0` while `loading`:** wait for `data-phase="ready"` before asserting "no offers".
- **A vendor fake by `page.addInitScript(fn, args)`:** a typed TS function works (Playwright serialises it; it sees only `args`, never module scope); change its state with `page.evaluate` on a `window.__…` object. A page reload re-runs it with the first args.
- **Seeing a transient phase:** hold the worker's POST with `page.route(glob, async (r) => { await gate; await r.continue(); })`, assert the screen, release, then `page.unroute`.
- **`build:web` is incremental now** (about 25 s per web mutant including the run), so a server mutation group is cheap.
- **Front block 10.246 is used: the next `-api` spec takes `10.245.x.y`.**

**Leg 243 (76a2), still true:**
- **Build constants in unit tests:** vitest defines no `__PLATFORM__` or `__SAMSUNG_CHECKOUT__`; a test loading code that reads them stubs them (`vi.stubGlobal`, then `vi.unstubAllGlobals()`).
- **Code another build must drop:** the `__PLATFORM__`/flag condition with the build's literals at the call site; a package module only a lazy file uses gets its own entry (package `exports` + the lint's entry-point list) and an `APP_LAZY` rule.
- **Mutation:** a guard that another guard covers survives; give the test an input that passes every other guard.
- **Patch scripts:** write them with the Write tool into `$CLAUDE_JOB_DIR/tmp`; Write turns backslash-u escapes into raw characters (raw `’` is fine in titles).
- **A one-off build with a flag on:** `sed -i` the constant, `pnpm build:tv --platform tizen --target app --skip-package --out artifacts/<dir>`, `sed -i` back, check `git diff --stat tv-defines.config.ts`.

**Leg 242 (76a1) and earlier, still true:**
- **A new licence route's touch list:** a `LICENCE_LIMITS` entry with its own scope (`licence.web.test.ts` pins the whole map); `test/lint-web-outbound.test.ts`'s file list; every `SamsungCheckout` fake gets the interface's new methods.
- **zod/mini `discriminatedUnion`:** an unknown or missing discriminator gives `invalid_union@<key>`; the other branch's keys are dropped from the output.
- **CI `media` flake:** Playwright's font install failing on Ubuntu mirror timeouts: wait for the run to end, then `rerun --failed`.
- **Samsung's long pages truncate in web-fetch:** re-read from the offset, or read the official sample zip as files (`python -I` + `zipfile`, redacting `securityKey`).
- **A `cd` in a Bash call moves the session's directory:** use absolute paths.
- **A pingback store on `e2e:web`:** the test plays the vendor's server with Node `fetch` straight to the API. **`page.unroute(CHECK)` mid-wait** makes the TV `exempt`.
- **Mutation runner:** keep each mutant's output and grep where it failed; a comment-only control per side first (vite for TV code, `cmd /c "pnpm build:web && …"` for server e2e, plain vitest for unit code). A web mutant leaves `apps/web/.next` built with it: run it last and `pnpm build:web` again.
- **`sed -i` on a line holding a regex literal** matched nothing and said nothing: use Edit, and check `git diff --stat`.
- **Paymentwall's SDK, read as files:** `onClose` then failure 1000 on leaving; success before the form closes; "Product is not found" leaves the preloader up.
- **`new URLSearchParams(...)` in a main-bundled TV file** pulls three core-js modules: use a regex on `location.search`.
- **A test helper `settle()` on real `setTimeout` hangs under fake timers:** check `vi.isFakeTimers()`.
- **The auto-mode classifier refuses a live call signed with a vendor's published test keys.** Don't retry or work around it.
- **CI on a server-only change:** `engines` and `media` show "skipping" and count among the 9.
- **A voucher run that worked may give no licence:** read `status.state` before thanking.
- **A reinstall in e2e:** `?device=<unique>`, `uploadBackup()`, the gallery-page `wipe()`, `page.goto` with the same query.
- **Background CI pollers get reaped for memory:** bounded foreground loops; foreground `sleep` is blocked, `timeout N tail -f /dev/null` isn't.
- **"Buy a licence" sits before "Close"** (the fourth button) for a trial, a lock or a pass, with or without a code.
- **The stand-in's request log and answers persist across tests in one Playwright worker:** reset them in `afterEach` (now including `config.licence.samsung = null`).
- **A default parameter swallows an explicit `undefined`:** use a named sentinel. **VNode walks miss element props.**
- **The fake store in e2e:** `FAKE_STORE_PRICES`; `&store=cancel|fail|none`; `&store=paymentwall` with `servePaymentwall`; `&store-held=pass|lifetime`; **`&store=samsung` with `installSamsungBilling` (76a3).**
- **The household before the buy;** one ask per run (`household`/`purchase`/`voucher`).
- **platform-browser never reaches a TV bundle;** TV-side files with new API names need the per-file probe.
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`. Arabic TV strings hold no Latin letters.
- **`gh run view --log-failed` printed nothing:** use `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **Pinned lists:** a new licence.js screen joins `licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `pairing.test.ts`; a new `TvDefines` field reaches `tv-defines.test.ts`, `bundle.test.ts` and `tools/build/test/fixtures/app-defines.ts`; run `pnpm typecheck` after the LAST source change.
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
  - the media job's Playwright font install (leg 242).

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped (memory).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets. Vendors' SDKs and their test keys never go in the repo; **Samsung's DPI security key never goes in the TV app or the repo** (the server makes the CheckValues; e2e uses made-up keys: `STAND_IN_SAMSUNG`, `E2E_SAMSUNG_ENV`).
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting, Cloudflare account action and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 244's call** (RELAY 76a3's "Refined in leg 244"; reversible): `e2e:web` runs a second `next start` with made-up Samsung env for the key route's spec, instead of giving the main e2e server Samsung's env (which would make the phone spec's Samsung purchase call Samsung's real staging host).
- **Leg 243's calls** (RELAY 76a2's "Refined in leg 243"; reversible until step 34): the Samsung store loads with licence.js and is made there; `Store.restore(customId)`, run at the Buy screen's opening only with a Lablo code kept; a `SUCCESS` without a readable invoice id takes the purchase list's unapplied invoice; 15 minutes, then failed; one config.xml with a slot; `SAMSUNG_CHECKOUT` false until Samsung's Q1 answer; the fake store's `restore` gives only `?store-held`'s purchase, once.
- **Leg 242's calls:** the server makes both Samsung lists' CheckValues and gives the app id and zone with them; no `getServiceCountryAvailability` call; the custom ID is the household id, no `webapis.sso`; `productinfo` in every build, `billing` and `sso.partner` in the Partner build; the purchase list's key to any known TV that proves the household; its limit 60 per 10 minutes.
- **Leg 240's small calls** (RELAY 75a2's "Refined in leg 240"): the `Store` union by `id`; a `null` shelf country for Paymentwall; the adapter's time limits; 12 checks 5 s apart, then "Check again"; the Arabic-only English line; prices by `Intl` in English; Paymentwall's stylesheets on only while its form is open.
- **Leg 239's calls stand:** the floor as code constants (pass US$5, lifetime US$15); 400 `price`; the hex `uid`. Omar's "2" (Paymentwall's Smart TV SDK) is in RELAY 75a and ADR-016.
- **Earlier legs' calls stand:** 74b: a voucher thanks only when its answer is a licence; 74a3: Buy opens with no store and takes vouchers, a receipt not taken is kept with "Try again"; 74a2/74a1: a purchase and a voucher are licence runs, the household made by a create before the buy, `Platform.store` optional.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **The store tickets** (`docs/store/payments-questions.md`): unanswered. Samsung's has 7 questions (Q7: may our server make the CheckValue?). Their answers can change steps 72–76; Q1's answer flips `SAMSUNG_CHECKOUT`.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; step 75 is open for 75b; step 76 is open for 76b (76a is ticked).
- **main.js at 98% (489.3 KB on Tizen):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever. **Step 77c's companion worker has its own budget (150 KB per worker).**
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`).
   - Samsung's ends with Q7 (may our server compute the `CheckValue`?).
   - Consider adding: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?".
   - **The Samsung Partner application was due 1 Dec.**
2. **76a3, watch the Samsung store on the desktop** (no keys to press: the spec drives it): `pnpm exec playwright test e2e/licence-samsung.spec.ts --headed --workers=1`, and on the real API `pnpm build:web`, then `pnpm e2e:web --project=tv e2e/licence-samsung-api.spec.ts --headed --workers=1` (needs the local database). Code to read: architecture.md "Built in step 76a3"; `e2e/fake-samsung-billing.ts`.
3. **76a2, press these keys** (desktop: `pnpm web:dev` with the local database, then `pnpm dev`): Settings › Licence › "Make a Lablo code", then reload with `&store-held=lifetime`; "Buy a licence": "Completing your purchase…", then the thanks; open it again: the offers, nothing posted. Code: architecture.md "Built in step 76a2"; ADR-016 §G; `platforms/tizen/config.xml`'s Checkout slot.
4. **76a1 (server only):** ADR-016 §G "Built in step 76a1", runbook web.md "Samsung's lists' CheckValues". By hand after `pnpm web:dev` with Samsung's env unset: `POST /v1/licence/samsung` answers 503.
5. **75a2b:** `pnpm exec playwright test -c playwright.web.config.ts e2e/licence-paymentwall-api.spec.ts --headed --workers=1` after `pnpm build:web`.
6. **75a2a, press these keys** (or `e2e/licence-paymentwall.spec.ts --headed --workers=1`): the two offers at `$19.99` and `$49.99` (in Arabic, the line «شاشات الدفع باللغة الإنجليزية.»); OK on Lifetime: Paymentwall's form; OK pays, OK closes: "Confirming your payment…", the code, the thanks. **Native read (Arabic):** the five strings after `'licence.thanks'` in `apps/tv/src/i18n/ar.ts`.
7. **75a1 (server only):** ADR-016's "Amended in step 75a1", runbook web.md step 8, config.md's "The LG's lock rule". Are the floors right (US$5 pass, US$15 lifetime)?
8. **74b:** `e2e/licence-reviewer.spec.ts` and `e2e/licence-reinstall.spec.ts` (`--headed --workers=1`).
9. **74a3:** `e2e/licence-buy.spec.ts --headed --workers=1`; native read of the 24 strings after `'lock.have'` in `ar.ts`.
10. **74a1:** Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
11. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
12. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
13. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
14. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
15. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
16. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs, a reinstall keeping the licence;
    - on the LG with Paymentwall's sandbox (75b); on the Samsung with Checkout's staging zone (76b);
    - a typed Lablo code's scrypt time on each TV.
17. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build` (10 known findings: counsel's draft, the store placeholders, the check's own test fixtures).

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application (due 1 Dec);
  - the two store tickets by 3 Dec (Samsung's with Q7);
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:**
    - the Vercel names `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - **a Cloudflare account for the relay (step 77)**;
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
- **Ninety-nine CLAUDE.md gaps wait for his word:**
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
  - **Candidate 99 (leg 244):** a test server that holds a vendor's credentials (even made-up ones) is separate from the one other specs use, and no test ever lets a request through to a route that would call the vendor's real host; the spec blocks and counts such requests, and the test recomputes any vendor signature itself rather than importing the server's function.
