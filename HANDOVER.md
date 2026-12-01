# Lablo IPTV: relay leg 238 opening prompt (written by leg 237, 2026-12-01)

You are leg 238 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–236** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73, 74a1, 74a2. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 735 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 237 (this one): step 74a3 refined, built, mutated and merged.** PR #273 merged as `9a0bce8`, 9/9 on the first run. With it **74a (the flow) is complete**; its parent line is still unticked (tick it with 74b or now: 74a1–74a3 are all done).
  - **The Buy screen** (`apps/tv/src/licence/screens/buy.ts`, `BuyScreens.tsx`, screen id `licence-buy`): "One licence is for up to 5 of your TVs", the 14-day refund, the shelf's offers as rows (72b's product names, the store's own price text in a badge marked as data), then "I have a voucher" and "Close".
    - **Who has it:** licence.js makes it when main's household host gives `id` (`HouseholdHost.id`, main: `dataEngine().licenceHouseholdId()`). The store is `platform.store`; **with no store (Tizen and webOS today) it opens anyway**, says the store can't sell here, and keeps "I have a voucher".
    - **The page's "Buy a licence"** sits before "Close" for a trial, a lock or a pass (`buyable`); the lock card's Buy opens the Buy screen.
    - **OK on an offer:** a create run (`checkNow({label})`), `host.id()`, `store.buy(product, id)`, then `checkNow({purchase: {country: shelf.country, store: store.id, product, receipt}})`. While it runs: a line and "Close" only.
    - **Failures:** a create's 409 → 73a's conflict line; other create failures or no id → "didn't go through"; store `cancelled` → quietly back on the offer; store `failed` → the line.
    - **A receipt the server didn't take** stays in licence.js (`unconfirmed`): "Try again" posts the same receipt; the screen reopens that way until it is taken. A receipt lost with a restart is the store's `restore()` (74b/76a: not built).
    - **It works:** the page thanks (`licence.thanks`, cleared at its next opening); a purchase that made the code (none kept when it began) shows 73a's code screen **in the Buy screen's place** (`showCode(none, over)`); otherwise the Buy screen closes. Over the lock card, the card closes once it is on top again. The page keeps its focus index (so "Close" for lifetime).
  - **"I have a voucher"** (`voucher.ts`, screen `licence-voucher`, field `licence-voucher-code`): the own keyboard's field (`codeTyped`), `readVoucher` (12 Crockford, spaces/dashes dropped, I/L → 1, O → 0), problems `required`/`length`/`invalid`, then `checkNow({voucher})`. 404 `unknown`, 409 `used` (focus on the field), else `failed` (focus on "Redeem"). It works: the voucher and Buy screens close (each when on top), the page thanks.
  - **The stand-in** (`tools/engines/src/licence-stand-in.ts`) answers `/v1/licence/purchase` (`purchase` answer field, `null` 503, a status refuses before anything is kept; 404/401/409; the household's lifetime or a year's pass, once per receipt: `receipts`) and `/v1/licence/redeem` (`voucher(code, licence)`, `vouchers` with `null` = used, `redeem` answer field, the TV's own licence in `tvLicences`).
  - **Words:** 24 new keys in `en-licence.ts` and `ar.ts`.
  - **Sizes:** main.js 488.9 → **489.0 KB** on Tizen (473.4 webOS); licence.js 37.1 → **48.4 of 200**; ar.js 72.2 → 74.3; settings.js and workers unchanged. No core-js module added (per-file probe).
  - **Gates:** typecheck, lint, `build:tv`; unit `apps/tv` 7,115, the rest 12,639; e2e (stand-in) licence specs + parental-first-pin 41/41 (new `e2e/licence-buy.spec.ts` 5/5); `e2e:web` licence specs 13/13 (new `e2e/licence-buy-api.spec.ts` 2/2, front block `10.249.x.y`, listed in both Playwright configs); text-fit 4/4 (Buy, its conflict and unconfirmed lines, the voucher's problem and notice); mutation `artifacts/mutate74a3.py` 64/64 unit (each by a failing test) and 3/3 e2e after a passing control.
  - **Docs:** architecture.md "Built in step 74a3"; RELAY 74a3's "Refined in leg 237" and "Built in leg 237", ticked; progress row 237. No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (1, 2, 3, 4, 7);
   - the "Standard done" block (phase 11), with its "No TV checks for now" line;
   - **step 74** (grep `^- \[ \] 74\. `): 74a3's "Refined in leg 237" and "Built in leg 237", then **74b**; then step 75 (75a) for what follows;
   - the last progress rows (236, 237).
2. **The code 74b builds on:** `e2e/licence-buy.spec.ts` and `e2e/licence-buy-api.spec.ts` (a purchase and a reviewer voucher are already in e2e, en and ar), `e2e/licence-household-api.spec.ts` (a wipe's restore brings the code back), `e2e/licence-voucher-api.spec.ts`, `e2e/licence-lock.spec.ts`, the stand-in's `licensed(householdId, null)` (a refund), `apps/web/src/server/licence.ts` (`refundedAt`, how `tokenFor` treats a refunded licence), `apps/web/admin/licence-cli.ts` (support's refund command, if any).
3. **Memory:** iptv-ui-test-gotchas (legs 228–237: Buy before Close, stand-in shared per worker, two TVs), iptv-web-backend-gotchas, iptv-data-layer-test-gotchas, iptv-text-fit-check, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `aaec471` (74a3's tick, row 237), `9a0bce8` (PR #273's merge = origin/main), `057e75a`;
   - `origin/relay/iptv-20261101-214120` = `057e75a` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 74b, "Tests"** (e2e of a purchase, a restore after reinstall, a refund that locks at the next check, a reviewer voucher; en and ar). **Refine first** and write what exists into the step: 74a3's specs already cover a purchase (stand-in and real API) and a reviewer voucher (stand-in on the lock card, real API from the page). Likely left:
   - **a restore after reinstall:** a TV that bought (household licence), wiped, its code typed or restored from the backup, licensed again (stand-in: the household keeps its licence; `e2e:web`: the real household route and the Licence row);
   - **a refund that locks at the next check:** the stand-in's `licensed(id, null)` with `next` locked, then `checkLicence()` → the lock card; on `e2e:web` the server's half by the token (memory: the bundled config has no locking rule, so prove the server's refusal by the token's state/seats, and the lock with the stand-in);
   - decide (small call, write it in the step) whether the store's `restore()` (receipts the server never got) belongs in 74b or 76a.
   - Then mutation (hand list first, an e2e control), CI, merge. Tick the parent 74a and 74 when 74b is done.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `9a0bce8..HEAD`; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`;
   - wait ~25 s, then **confirm `gh pr checks N --json bucket --jq length` says 9** before trusting the poller;
   - one background poller: `until [ "$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[] | select(.bucket=="pending")] | length')" = "0" ]; do sleep 45; done`;
   - green: `gh pr merge N --merge`, then private at once;
   - red: private first, read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`, grep `##[error]` and `✘`); a known flake gets `gh run rerun <id> --failed` (public again);
   - then wait ~20 s, `git fetch`, `git merge --ff-only origin/main`, tick, add a progress row, commit.
5. **Then 75a** (LG: Paymentwall's adapter) if the leg is still light; it needs the Paymentwall `email`/`uid` questions noted below.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `aaec471`, `9a0bce8` (= origin/main), `057e75a`, `5067c83`, `617f3d6`. The two after `9a0bce8` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 237 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (current: no web change since 74a1), `apps/web/src/generated/prisma`, `dist/` (this leg's `build:tv`, current with 74a3), `.cache/*`;
  - in `artifacts/`: `mutate74a3.py`, `mutate74a3-unit.log`, `mutate74a3-e2e.log`, `typecheck74a3.log`, `lint74a3.log`, `build74a3.log`, `unit74a3-tv.log`, `unit74a3-rest.log`, `e2e74a3-*.log`, `e2eweb74a3*.log`, `textfit74a3.log`; screenshots `artifacts/screenshots/licence-buy-*`, `licence-voucher-*` and `text-fit/*-licence-buy*`, `*-licence-voucher*`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 74a3, by CI 9/9 (PR #273), mutation 64/64 + 3/3, the local gates above, and in a browser through e2e: the fake store's shelf, cancel, fail and none; a purchase on the stand-in and on the real household and purchase routes; a voucher on the stand-in and the real redeem route; text-fit at both sizes in both languages;
  - 74a2, 74a1, 73c, 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #272, #271, #270, #269, #268, #267) and mutation.
- **Not verified:**
  - the Buy screen on a real TV (no store there yet: it should say the store can't sell here and take vouchers);
  - the store's `restore()` path (not built: a receipt lost with a restart);
  - licence.js opened from the store build in a browser (no e2e opens it from `dist/`);
  - a server-side lock on the real API in e2e (the bundled config has no locking rule: the real server answers `exempt`);
  - two real TVs linking each other; the link from a real phone;
  - on the real TVs: licence.js's English words, 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch, the voucher and Buy;
  - earlier legs' lists:
    - on the TVs or the Chromium 68 walk: the lock card, the webOS Back from the card, and "Watch" from My teams under the lock;
    - the native read of the Arabic strings (now also 74a3's 24);
    - outside parties: Paymentwall's real pingbacks, Samsung's open questions (71c1/71c2), and the 503s and `browser`/`fake` refusals on Vercel;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **"Buy a licence" sits before "Close"** on the page for a trial, a lock or a pass: walks to Close gain a step, and pinned button lists gain `licence-buy`. After a purchase the page keeps its focus index ("Close" for lifetime).
- **The stand-in's request log persists across tests in one Playwright worker:** clear it in `afterEach` (`config.licence.requests.length = 0`), with its new fields (`purchase`, `redeem`, `vouchers`, `tvLicences`, `receipts`).
- **A test helper's default parameter swallows an explicit `undefined`:** use a named sentinel.
- **VNode walks miss element props:** a ListRow's `badges` is a prop; a Badge has `label`/`testId` like a Button (filter buttons by no `tone`).
- **The fake store in e2e:** `FAKE_STORE_PRICES` from `packages/platform-browser/src/fake-store` (the package exports only `.`); a mode by `page.goto('/?…&store=cancel')` after onboarding (the profile stays).
- **Buy needs the create to answer a state the test wants:** on the lock card, a create answered `trial` lifts the lock under the Buy screen (the card closes when it comes back on top). In text-fit the create answers `locked` to keep the card.

**Leg 236 (74a2), still true:**
- **The household before the buy:** Samsung's `buyItem` takes the household id (`OrderCustomID`), so a create run comes before `store.buy`. The worker's purchase refuses (`refused`, nothing sent) with no household kept.
- **One ask per run:** the worker throws a `TypeError` for a run carrying two of `household`/`purchase`/`voucher`; the schedule keeps one pending ask (a second `checkNow(ask)` replaces it). The Buy and voucher screens send nothing while their run runs.
- **The CI poller's empty case:** `until [ pending = 0 ]` ends at once while no check has registered. Confirm 9 checks first.
- **platform-browser never reaches a TV bundle** (`__PLATFORM__`); TV-side files still need the per-file probe (`tools/build/src/zz-polyfill-probe.ts` with `transformSync` and bundle.ts's preset against `git show HEAD:<f>`; delete it after).

**Leg 235 (74a1), still true:**
- **New licence.js words go in `apps/tv/src/i18n/en-licence.ts`** (and `ar.ts`), never `en.ts`; tests and e2e read them through `ENGLISH` (`apps/tv/src/i18n/english.ts`).
- **`gh run view --log-failed` printed nothing:** fetch a failed job's log with `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`.
- **Patch scripts go through Write**, then `python -I -X utf8 <file>`. **The shell's cwd** can reset to the main checkout: always use absolute worktree paths.

**Leg 234 (73c) and earlier, still true:**
- **The real server's bundled config has `licence.rules: []`:** on `e2e:web` every unlicensed TV is `exempt`; a lock there is only the TV's own (abort its check, move `licence.first` back). Prove the server's half by the token.
- **Two TVs in one e2e** (`e2e/two-tvs.ts`); keep the stand-in's `next` at `null` while a TV onboards, then answer `locked` and call `checkLicence()`.
- **Equivalent mutants:** a guard a later function also handles; name them. Run a comment-only control before reading fast e2e kills. Check each kill failed a test (`ast.literal_eval` on the log lines).
- **Pinned lists:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches `tools/engines/src/pairing.test.ts`. Run `pnpm typecheck` after the LAST source change.
- **A background full `pnpm test` gets reaped:** in the foreground, `vitest run apps/tv --maxWorkers=3`, then `vitest run tools test packages apps/web --maxWorkers=3`.
- **`e2e:web` specs** are listed in both Playwright configs; each takes its own front block (10.249–10.254 are used: the next takes `10.248.x.y`). `front.forwarded`/`received` include the CORS preflight: filter by method.
- **The e2e walks:** the Licence page's join button and the lock card's "have" open `licence-link`; `remote.go('OK', 'licence-link/actions/0')` → `licence-join/field/0`. The remove dialog: `buttons/0` Cancel, `buttons/1` Remove.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; canonical `bytes32`/`bytes16` test ids; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; Arabic TV catalog strings hold no Latin letters; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; no CSS `min()`/`max()` in main.js; probe new TV files for core-js injections.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
- **CI takes about 19–22 minutes** (PR #273: about 20, 9/9).
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59, and an artifact upload's ECONNRESET.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes; background shells can be reaped while idle.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 237's small calls** (reversible; RELAY 74a3's "Refined in leg 237" and "Built in leg 237"):
  - the Buy screen opens with no store (it says so and takes vouchers), so reviewers' vouchers work on every TV;
  - "Buy a licence" for a trial, a lock or a pass (a pass can become lifetime), not lifetime or exempt;
  - a receipt the server didn't take is kept in licence.js for the session with "Try again" (no `restore()` yet);
  - a voucher that works after its screen closed still closes the Buy screen; the page thanks (`licence.thanks`).
- **Leg 236's and 235's calls** stand (a purchase and a voucher as licence runs, the household by a create before the buy, the country on the shelf, `Platform.store` optional; the English part in `en-licence.ts`).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today); 2. yes, when a PIN is set.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **For 76a:** the Samsung store reads the TV's country (its shelf's `country`) and passes the household id as `OrderCustomID`; its `restore()` gives unapplied invoices.
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; 74a's parent line is unticked though 74a1–74a3 are done.
- **main.js at 98% (489.0 KB):** licence words go to licence.js; the pairing screen as a lazy file (10.7 KB) is the next lever.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers (its setBusy race keeps failing CI); text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding: to Samsung's, "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?"; to the LG ticket, the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **74a3, press these keys** (or `pnpm exec playwright test e2e/licence-buy.spec.ts --headed --workers=1`):
   - Settings › Licence: "Buy a licence" before "Close"; OK: "Buy a licence" with "1-year pass US$19.99" and "Lifetime licence US$49.99" (the desktop's made-up prices), 5 TVs, the 14-day refund;
   - Lifetime: "Your Lablo code" appears; "Done": "Lifetime licence" and "Thank you. Your licence is on.";
   - "I have a voucher": type `K7Q2` and Redeem: "A voucher code has 12 letters and digits…";
   - add `&store=none` to the URL: "This TV's store doesn't sell Lablo here…";
   - **native read (Arabic):** the 24 strings after `'lock.have'` in `apps/tv/src/i18n/ar.ts` (`licence.buy` … `licence.voucherFailed`).
3. **74a1** (nothing should look different): Settings › Licence in English, then Arabic and back. **73c:** `e2e/licence-two-tvs.spec.ts --headed --workers=1`.
4. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; native read of the 20 strings after `licence.linkType` in `ar.ts`.
5. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
6. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
7. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
8. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
9. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - on both TVs: the licence worker, the chip, licence.js's pages in English and Arabic, the lock card, the Buy screen (no store yet: its line and the voucher), the link screen (a real phone scanning the QR), "Add a TV" between the two TVs;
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
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy (the Buy screen says "a refund within 14 days"), the DMCA agent;
  - a household's data deletion (licence.md case 6);
  - the privacy text must name: funnel telemetry (with the trial's start and the lock), the chosen city, and the licence's per-TV id and its consent wording;
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Ninety-two CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidate 88 (leg 233):** after the last source change of a leg, run the full typecheck and every test file that pins a list the change extends, and when a background full run is cut short, read its partial log for failures before leaving the rest to CI.
  - **Candidate 89 (leg 234):** an `e2e:web` spec can't show a lock from the server: the bundled config has no locking rule, so the real server answers `exempt`. Prove the server's half by its token, and the lock with the stand-in and the server's own tests.
  - **Candidate 90 (leg 235):** English words that only a lazy file reads live in that file's own part (`apps/tv/src/i18n/en-licence.ts` for licence.js), never in `en.ts`; tests and e2e read them through `ENGLISH`.
  - **Candidate 91 (leg 236):** before trusting a "wait until no CI check is pending" loop, confirm the PR lists all its checks (9 here): with none registered yet, the loop ends at once.
  - **Candidate 92 (leg 237):** e2e tests that share a stand-in in one Playwright worker reset its request log and answers in `afterEach`, so each test reads only its own requests.
