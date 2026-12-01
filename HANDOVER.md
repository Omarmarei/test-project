# Lablo IPTV: relay leg 239 opening prompt (written by leg 238, 2026-12-01)

You are leg 239 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–237** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73, 74a1–74a3. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 740 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 238 (this one): step 74b refined, built, mutated and merged.** PR #274 merged as `cd620b0`, 9/9 on the first run. **Step 74 is complete** (74a's parent, 74b and 74 ticked).
  - **What 74b found existing:** a purchase was in e2e already (74a3's `licence-buy`, stand-in, and `licence-buy-api`, real API; en and ar).
  - **`e2e/licence-reinstall.spec.ts`** (stand-in, en and ar): a TV with `?device=` buys lifetime, `uploadBackup()`, is wiped and started again. The backup brings the code back with no key pressed. The first check comes from the same `tvId` (its key is the device ID's) and answers lifetime, with no card, although the checks now say a TV's own trial is over. "Show the Lablo code" shows the same code. Then `licensed(id, null)` (a refund): the token holds until the next check, which locks (the card, its Buy offering the store again).
  - **`e2e/licence-reinstall-api.spec.ts`** (`e2e:web`, front block `10.248.x.y`, in both Playwright configs): the same on the real household and purchase routes with the fake store. After the wipe, `page.unroute(CHECK)`: the real server's first check answers lifetime (one seat, this TV's). Support's `pnpm licence refund --store fake --ref <receipt> --yes` sets `refundedAt`; the next check answers `exempt` (the bundled config has no locking rule).
  - **`e2e/licence-reviewer.spec.ts`** (stand-in, en and ar): the runbook's reviewer order. The `lock` code from Settings › Licence › "Buy a licence" › "I have a voucher" (the page says locked, no thanks, Settings stays open); Back out of Settings meets the card; the `lifetime` code from the card's Buy (the card goes).
  - **A fix found refining:** a `lock` code thanked ("Thank you. Your licence is on.") over a locked page. Now `voucher.ts` calls `redeemed(result.status.state === 'licensed')`, `buy.ts` passes it as `done(made, over, thanks)` (a purchase always thanks), and `licence-page.ts`'s `thank` sets `bought` only when `thanks`. No new words.
  - **The stand-in:** `voucher(code, 'lock')` (used up, no licence kept, the answer is `redeem`'s).
  - **Docs:** docs/runbooks/licence.md "Where a TV takes a code" (the reviewer's steps on the TV); architecture.md "Built in step 74b"; RELAY 74b's "Refined in leg 238" and "Built in leg 238"; progress row 238.
  - **The store's `restore()` stays for 76a** (only Samsung's store keeps receipts the server never got).
  - **Sizes unchanged:** main.js 489.0 KB on Tizen (473.4 webOS), licence.js 48.4 of 200.
  - **Gates:** typecheck, lint, `build:tv`, `build:web`; unit `apps/tv` 7,118, the rest 12,643; e2e (stand-in) licence specs + parental-first-pin 45/45; `e2e:web` licence specs 15/15; mutation `artifacts/mutate74b.py` 10/10 unit (each by a failing test) and 5/5 e2e after a passing control.
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 3, 7); the "Standard done" block (phase 11), with its "No TV checks for now" line; **step 75** (grep `^- \[ \] 75\. `: 75a, then 75b); step 76 for what follows; the last progress rows (237, 238).
2. **For 75a (LG: Paymentwall):**
   - `docs/research/04-store-server-apis.md` §4 ("Widget call with an ad-hoc product": the Checkout API's one-time call, its required parameters) and §9 (`uid`: "Alphanumeric, up to 64 characters long"; persistent and unique per user);
   - the server's pingback (step 71c2): `apps/web/src/server/stores/paymentwall.ts`, its route under `apps/web/src/app/v1/licence/paymentwall/`, `licence.ts`'s pingback handling (type 0 gives the household `uid` names a licence; type 2 refunds);
   - `packages/platform-webos/` (no `store` yet: `Platform.store` is optional), platform-api's `Store` (`products()` a shelf with the country, `buy(product, customId)`, `restore()`), `packages/platform-browser/src/fake-store.ts` (the pattern);
   - licence.js's Buy screen (`apps/tv/src/licence/screens/buy.ts`): the order is a create, `host.id()`, `store.buy(product, id)`, then `checkNow({purchase})`. A Paymentwall purchase has no receipt on the TV (the pingback reaches the server), so 75a must decide what `buy()` answers and how the TV learns the licence (a check after the phone pays, or polling).
   - docs/PLAN-2.md's LG payment lines, and `docs/store/payments-questions.md` (the LG ticket).
3. **Memory:** iptv-web-backend-gotchas, iptv-ui-test-gotchas (legs 228–238), iptv-webos-acg (75a promises no luna call), iptv-tv-bundle-polyfills (main.js at 98%: new TV words go to licence.js), mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `1f2c98a` (RELAY tick 74b/74, row 238), `cd620b0` (PR #274's merge = origin/main), `823fa64`;
   - `origin/relay/iptv-20261101-214120` = `823fa64` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 75a, "The adapter." Refine first** and write what changes into the step. Two questions to settle at the start:
   - **`email` (against decision 7, "no email").** The research lists `email` among the Checkout API widget call's required parameters; it was never checked on the live page.
     - First check the official page (`https://docs.paymentwall.com/reference/widget-api` or the APIS page the research cites; ask web-fetch for verbatim quotes).
     - If it can be left out, or Paymentwall's hosted form asks the buyer itself, nothing changes.
     - If it is required, the leg's recommendation could be: the phone (the QR's page on our web app) asks the buyer's email for Paymentwall's receipt; the server signs the widget URL with it and never keeps it; the licence still rides the Lablo code.
     - Whether that fits decision 7 is Omar's call: end the leg as **needs-you** with a numbered choice (1. the phone asks it, never kept; 2. Paymentwall's form only, if allowed; 3. another store flow), unless the page settles it.
   - **`uid`:** the household id is 43 base64url characters with `-` and `_`, but Paymentwall wants alphanumeric (64 at most). A small call: the id's 32 bytes as 64 hex characters, mapped back by the pingback (check that `fromPaymentwall` agrees).
   - Then the adapter (platform-webos's `store`: products from the config's prices per country? a QR to pay on the phone), the `webos` lock rule in the config, no luna call (the ACG check stays empty), tests first, mutation, e2e en and ar, text-fit for any new screen.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `cd620b0..HEAD` (grep the diff; the "rotate the lionz password" reminder line is already public and holds no password);
   - make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`;
   - wait ~30 s, then **confirm `gh pr checks N --json bucket --jq length` says 9**;
   - wait for CI **with bounded foreground loops** (a background poller was reaped for memory this leg): `for i in $(seq 1 11); do <pending and fail counts>; break when pending=0 or fail>0; timeout 45 tail -f /dev/null; done`, about 9 minutes per call, two or three calls;
   - green: `gh pr merge N --merge`, then private at once; red: private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`), a known flake gets `gh run rerun <id> --failed` (public again);
   - then wait ~25 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `1f2c98a`, `cd620b0` (= origin/main), `823fa64` (= origin/relay), `013f658`, `aaec471`. The two after `cd620b0` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 238 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `dist/` (this leg's `build:tv`, current), `.cache/*`;
  - `apps/web/.next`: **rebuilt clean after the web mutant** (`pnpm build:web` ran last on clean source);
  - in `artifacts/`: `mutate74b.py`, `mutate74b-unit.log`, `mutate74b-e2e.log`, `typecheck74b.log`, `lint74b.log`, `build74b.log`, `buildweb74b.log`, `unit74b-tv.log`, `unit74b-rest.log`, `e2e74b-standin.log`, `e2e74b-licence.log`, `e2eweb74b*.log`; screenshots `artifacts/screenshots/licence-reinstall-*`, `licence-reviewer-*`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 74b, by CI 9/9 (PR #274), mutation 10/10 + 5/5, the local gates above, and in a browser through e2e: a reinstall's restore with the same TV on the stand-in and on the real household, purchase and check routes; a refund locking at the next check (stand-in) and the real server's next check no longer licensed after the CLI's refund; a reviewer's `lock` then `lifetime` codes through the screens (stand-in);
  - 74a3, 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #273, #272, #271, #270, #269, #268, #267) and mutation.
- **Not verified:**
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: `exempt`); a `lock` code on the real API through the screen (it answers `exempt` there and the page loses "Buy a licence");
  - the Buy screen and vouchers on a real TV (no store there yet); the store's `restore()` (not built: 76a);
  - licence.js opened from the store build in a browser;
  - two real TVs linking each other; the link from a real phone;
  - on the real TVs: licence.js's English words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch, the voucher and Buy;
  - earlier legs' lists: the lock card, the webOS Back from it, and "Watch" from My teams under the lock, on the TVs or the Chromium 68 walk; the native read of the Arabic strings (74a3's 24 among them); Paymentwall's real pingbacks, Samsung's open questions (71c1/71c2), the 503s and `browser`/`fake` refusals on Vercel; the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **A voucher run that worked may give no licence:** a reviewer's `lock` code is taken (no failure) and answers `locked`/`exempt`/`trial`. Read `status.state` before thanking. The stand-in's `voucher(code, 'lock')`.
- **A reinstall in e2e:** `?device=<unique>` (the onboarding's "Allow" makes the licence key the device ID's), `uploadBackup()`, the gallery-page `wipe()`, `page.goto` with the same query: `backup-start` shows `welcome`, the live list fills, and the server sees the same `tvId`. The config server's backup stand-in serves stand-in specs.
- **On `e2e:web`, `page.unroute(CHECK)`** lets the real server answer: `licensed` for a TV seated in a household with a licence (a licence wins over the rule), else `exempt`. Front blocks 10.248–10.254 are used: **the next spec takes `10.247.x.y`**.
- **A web mutant leaves `apps/web/.next` built with it** after the source is restored: run it last and `pnpm build:web` again (about 30 s) before any other `e2e:web` run.
- **The background CI poller was reaped for memory** (Claude Code's note: don't restart it unasked). Bounded foreground loops worked; foreground `sleep` is blocked, `timeout N tail -f /dev/null` isn't.
- **`sed` with a `/` inside the pattern** (a regex like `\.ts$/`) silently changed nothing: patch with a python script (`python -I -X utf8 -`, `newline=""`), and grep after.

**Leg 237 (74a3), still true:**
- **"Buy a licence" sits before "Close"** on the page for a trial, a lock or a pass: walks to Close gain a step; after a purchase the page keeps its focus index ("Close" for lifetime).
- **The stand-in's request log and answers persist across tests in one Playwright worker:** reset them in `afterEach` (`requests.length = 0`, `purchase`, `redeem`, `vouchers`, `tvLicences`, `receipts`, `households`).
- **A test helper's default parameter swallows an explicit `undefined`:** use a named sentinel. **VNode walks miss element props:** a ListRow's `badges` is a prop; filter buttons by no `tone`.
- **The fake store in e2e:** `FAKE_STORE_PRICES` from `packages/platform-browser/src/fake-store`; a mode by `page.goto('/?…&store=cancel|fail|none')` after onboarding.

**Leg 236 (74a2) and 235 (74a1), still true:**
- **The household before the buy:** Samsung's `buyItem` takes the household id (`OrderCustomID`), so a create run comes before `store.buy`. **One ask per run** (`household`/`purchase`/`voucher`); the schedule keeps one pending ask.
- **The CI poller's empty case:** `until [ pending = 0 ]` ends at once while no check has registered: confirm 9 first.
- **platform-browser never reaches a TV bundle;** TV-side files with new API names need the per-file probe (`tools/build/src/zz-polyfill-probe.ts`, deleted after).
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`; tests read them through `ENGLISH`.
- **`gh run view --log-failed` printed nothing:** use `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.

**Leg 234 (73c) and earlier, still true:**
- **The real server's bundled config has `licence.rules: []`:** on `e2e:web` every unlicensed TV is `exempt`; a lock there is only the TV's own (abort its check, move `licence.first` back). Prove the server's half by the token.
- **Two TVs in one e2e** (`e2e/two-tvs.ts`); keep the stand-in's `next` at `null` while a TV onboards, then answer `locked` and call `checkLicence()`.
- **Mutation:** equivalent mutants named; a comment-only control first in the e2e group; check each kill failed a test (reread a fast or odd kill once).
- **Pinned lists:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `tools/engines/src/pairing.test.ts`. Run `pnpm typecheck` after the LAST source change.
- **A background full `pnpm test` gets reaped:** in the foreground, `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web apps/mock-provider --maxWorkers=3`.
- **`e2e:web` specs** are listed in both Playwright configs; `front.forwarded`/`received` include the CORS preflight: filter by method.
- **The e2e walks:** the page's join button and the lock card's "have" open `licence-link`; the lock card's actions/0 is Buy.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; Arabic TV catalog strings hold no Latin letters; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; no CSS `min()`/`max()` in main.js.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~25 s before the next git call.
- **CI takes about 20 minutes** (PR #274: 9/9).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59, an artifact upload's ECONNRESET.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped (memory).
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 238's small calls** (reversible; RELAY 74b's "Refined in leg 238"):
  - a voucher thanks only when its answer is a licence; a purchase always thanks;
  - the store's `restore()` belongs to 76a (Samsung keeps unapplied invoices; Paymentwall's purchases reach the server by its pingback; the fake store's receipts live only for the page);
  - no reviewer test on the real API (a `lock` code answers `exempt` there; the server's half is in its own tests, 71d).
- **Earlier legs' calls stand** (74a3: Buy opens with no store and takes vouchers; "Buy a licence" for a trial, a lock or a pass; a receipt the server didn't take kept with "Try again". 74a2/74a1: a purchase and a voucher as licence runs, the household by a create before the buy, the country on the shelf, `Platform.store` optional, the English part in `en-licence.ts`).
- **For 75a:** Paymentwall's `email` against decision 7 (step 3 above); `uid` as the household id's 64 hex characters (a small call).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **For 76a:** the Samsung store reads the TV's country and passes the household id as `OrderCustomID`; its `restore()` gives unapplied invoices (the call site in licence.js is built there too).
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 98% (489.0 KB):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers (its setBusy race keeps failing CI); text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding: to Samsung's, "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?"; to the LG ticket, the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **74b, a store reviewer's two codes** (or `pnpm exec playwright test e2e/licence-reviewer.spec.ts --headed --workers=1`): Settings › Licence › "Buy a licence" › "I have a voucher": a `lock` code leaves the page saying "Lablo is locked" with no thanks; Back out of Settings: the lock card; its Buy › "I have a voucher" › the `lifetime` code: the card goes. **The reinstall and refund:** `e2e/licence-reinstall.spec.ts --headed --workers=1` (the wipe, "Welcome back", lifetime again; then the card after the refund).
3. **74a3, press these keys** (or `e2e/licence-buy.spec.ts --headed --workers=1`): Settings › Licence: "Buy a licence" before "Close"; the two offers at the desktop's made-up prices, 5 TVs, the 14-day refund; Lifetime: "Your Lablo code", then "Lifetime licence" and the thanks; "I have a voucher" with `K7Q2`: the length line; `&store=none`: "This TV's store doesn't sell Lablo here…". **Native read (Arabic):** the 24 strings after `'lock.have'` in `apps/tv/src/i18n/ar.ts`.
4. **74a1** (nothing should look different): Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
5. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
6. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
7. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
8. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
9. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
10. **On the real TVs after the build-out (option C):**
    - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
    - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
    - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen (no store yet: its line and the voucher), the link screen (a real phone scanning the QR), "Add a TV" between the two TVs, a reinstall keeping the licence;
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
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, and the licence's per-TV id and its consent wording;
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Ninety-three CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidate 88 (leg 233):** after the last source change of a leg, run the full typecheck and every test file that pins a list the change extends; when a background full run is cut short, read its partial log for failures before leaving the rest to CI.
  - **Candidate 89 (leg 234):** an `e2e:web` spec can't show a lock from the server: the bundled config has no locking rule, so the real server answers `exempt`. Prove the server's half by its token, and the lock with the stand-in and the server's own tests.
  - **Candidate 90 (leg 235):** English words that only a lazy file reads live in that file's own part (`apps/tv/src/i18n/en-licence.ts` for licence.js), never in `en.ts`; tests and e2e read them through `ENGLISH`.
  - **Candidate 91 (leg 236):** before trusting a "wait until no CI check is pending" loop, confirm the PR lists all its checks (9 here): with none registered yet, the loop ends at once.
  - **Candidate 92 (leg 237):** e2e tests that share a stand-in in one Playwright worker reset its request log and answers in `afterEach`, so each test reads only its own requests.
  - **Candidate 93 (leg 238):** when a background watcher (a CI poller, an e2e run) is reaped for memory, don't restart it in the background: wait with bounded foreground loops, and run heavy checks one at a time.
