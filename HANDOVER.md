# Lablo IPTV: relay leg 235 opening prompt (written by leg 234, 2026-12-01)

You are leg 235 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–233** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73a, 73b. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 700 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 234 (this one): step 73c built, mutated and merged; step 73 ticked; 74a split.** PR #270 merged as `47575af`, 9/9 checks on the first run.
  - **Two TVs in one e2e** (`e2e/two-tvs.ts`): TV B is a browser context of its own (`secondContext(browser)`: its own IndexedDB, so its own TV key; on `e2e:web` also its own `?device=`). Helpers: `tvOn`, `makeCode`, `openTvs`, `moveTo`, `typeIn`, `sendTo`, `shownLinkCode`, `linkFromCard`, `removeRow`, `tvRows`, `checkNow`, `licence`.
  - **The story:**
    - A makes the code; its household is licensed (lifetime) and holds four other TVs (five seats);
    - B's join from A's code is a sixth seat, refused on both TVs in their own words;
    - A frees a seat, B joins (licensed by the household), and A lists five TVs;
    - A removes B: B's next check answers its own state while A stays licensed;
    - no code, key, label key or label crosses in the clear.
  - **`e2e/licence-two-tvs.spec.ts`** (stand-in): twice, A en/B ar and A ar/B en; B locks at its next check (the card again).
  - **`e2e/licence-two-tvs-api.spec.ts`** (`e2e:web`, front block `10.250.x.y`, listed in both Playwright configs):
    - A in Arabic, B in English; the lifetime voucher comes from support's CLI and is redeemed with A's id;
    - the four other TVs are the test's, joining through the real `POST /v1/licence/seat`;
    - B comes in by Settings › Licence › "I have a Lablo code";
    - after the removal, B's next check is `exempt` with no seat (see the gotcha on the bundled config).
  - **The licence stand-in** (`tools/engines/src/licence-stand-in.ts`): `licensed(householdId, licence | null)` and `StandInHousehold.licence`. As the server's `tokenFor` does, a token answer (`next`, `household`, `join`) for a TV seated in a licensed household becomes `licensed` with that licence. A TV with no seat gets the answer as it is. `null` and a status answer stay as they are. `licensed(id, null)` stands for 74b's refund.
  - **The server's test** `licence-household.web.test.ts` ("frees the seat…") now goes past the trial: the removed TV is `locked`, the other stays licensed.
  - **No product code.** main.js unchanged (494.0 of 500 KB on Tizen).
  - **Gates:**
    - engines unit 465 (stand-in 10), household server tests 46, lint, typecheck;
    - e2e 2/2 (13 s each), `e2e:web` 1/1, the neighbouring licence specs 31/31;
    - mutation `artifacts/mutate73c.py`: 15/16 unit (`status-through` equivalent: `token()` answers a status first), and 3/3 e2e with a passing control.
  - **74a split** (RELAY 74a's "Split in leg 234"): 74a1 the lever, 74a2 `Store`, the fake store and the worker's purchase and redeem, 74a3 the Buy screen and the voucher entry.
  - **Docs:** architecture.md "Built in step 73c"; RELAY 73c's "Refined in leg 234" and "Built in leg 234"; progress row 234. No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 3, 4, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 74** (grep `^- \[ \] 74\. `): 74a's "Split in leg 234", then **74a1**; 74b; the last progress rows (233, 234).
2. **The code 74a1 builds on** (refine against these first):
   - the i18n: `apps/tv/src/i18n/en.ts` (the English catalog in main), `ar.ts`, `apps/tv/src/i18n/*` (how `loadLanguage` adds ar.js; the catalog's typing and `t()`), the pseudo-locale (en-XA);
   - the lazy files: `apps/tv/src/lazy/lazy-file.ts`, `licence-file.ts` and `licence-file.test.ts`, `tools/build/src/lazy-files.ts` (APP_LAZY), `tools/build/src/budgets.ts`;
   - licence.js's screens (`apps/tv/src/licence/screens/*`), main's one licence word (`licence.chip` in `live/LiveApp.tsx`);
   - the tests that read words: e2e specs import `EN`/`AR` (`e2e/licence-*.spec.ts`, `e2e/text-fit*.ts`), the catalog parity tests (grep `AR` parity / missing keys in `apps/tv/src/i18n/*.test.ts`).
3. **Memory:** iptv-tv-bundle-polyfills (leg 234's word count and the measuring method), iptv-i18n-on-demand (step 61d: ar.js), iptv-store-build-test-copy (APP_LAZY, one line per lazy file), iptv-ui-test-gotchas (legs 228–234), iptv-text-fit-check, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `5789058` (73c's tick, row 234, 74a split), `47575af` (PR #270's merge = origin/main), `05bc56a`, `dbf91bf`;
   - `origin/relay/iptv-20261101-214120` = `05bc56a` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 74a1, "The lever: licence.js's English words in licence.js"** (Standard done: refine first against the files above, write what changed into the step, tests first).
   - **The measurement (leg 234):** of `en.ts`'s 88 `licence.*`/`lock.*` words, 87 are read only by licence.js (about 5.5 KB of text). Main reads only `licence.chip`. Re-measure with the method in memory iptv-tv-bundle-polyfills: each key's quoted literal in `apps/tv/src` outside tests and i18n.
   - **Likely shape (to confirm in the refinement):**
     - an English part licence.js carries (e.g. `apps/tv/src/i18n/en-licence.ts`, imported only by licence.js), added to the app's English catalog when licence.js loads, as ar.js adds Arabic;
     - `t()`'s key typing keeps both parts;
     - the Arabic parity test runs over both parts, and en-XA covers them;
     - a test pins which file reads each key: every key licence.js reads is in its part, and none main reads is;
     - e2e that import `EN` keep working (they read the merged words).
   - Watch the loading order: a licence.js screen must never draw before its English part is in (the loading screen covers the load), and an Arabic TV still needs ar.js.
   - **Measure main.js before and after** (`pnpm build:tv`; expect about −5 KB), and licence.js's growth (lazy budget 200 KB; it is 31.7).
   - Mutation of the new loading logic (hand list first); text-fit is N/A unless a view changes.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `47575af..HEAD`; make the repo public; wait ~30 s (`timeout 30 tail -f /dev/null`); push; `gh pr create`; wait ~25 s;
   - wait with one background poller (`until [ "$(gh pr checks N -R Omarmarei/Lablo --json bucket --jq '[.[] | select(.bucket=="pending")] | length')" = "0" ]; do sleep 45; done`), and do no foreground waits on it;
   - green: `gh pr merge N --merge`, then private at once;
   - red: private first, read the log (`##[error]` too); a known flake gets `gh run rerun <id> --failed` (public again);
   - then `git fetch`, `git merge --ff-only origin/main`, tick 74a1, add a progress row, commit.
5. **Then 74a2** if the leg is still light.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `5789058`, `47575af` (= origin/main), `05bc56a`, `dbf91bf`, `cce1724`. The two after `47575af` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows (the global setup remakes it per `e2e:web` run).
- **The relay run:** session 234 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (current: has `/v1/link`), `apps/web/src/generated/prisma`, `dist/` (leg 233's `build:tv`, still current: no product change since), `.cache/*`;
  - in `artifacts/`: `mutate73c.py` and its `-unit`/`-e2e` logs, `e2e73c-1.log`, `e2e73c-neighbours.log`, `e2eweb73c-1.log`, `typecheck73c.log`, `lint73c.log`, `unit73c-engines.log`, `unit73c-web.log`, screenshots `licence-two-tvs-*.png`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 73c, by CI 9/9 (PR #270), mutation (15/16 unit with one equivalent, 3/3 e2e) and the local gates above;
  - 73b2b2, 73b2b1 and 73b2a, by CI 9/9 each (PRs #269, #268, #267) and mutation.
- **Not verified:**
  - **a server-side lock on the real API in e2e**: the bundled config has no locking rule, so the real server answers `exempt`. The lock is shown by the stand-in spec and by the server's unit test with a locking policy;
  - two real TVs linking each other: "Add a TV" on a real TV (the own keyboard there, a licence worker per poll on a 2020 Samsung), and the link from a real phone;
  - on the real TVs: 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch; the voucher from the TV (74a3);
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
- **The real server's bundled config has `licence.rules: []`.** On `e2e:web`, every TV with no licence is `exempt`. The server never answers `trial` or `locked` there, and no env setting overrides the policy.
  - A lock on `e2e:web` is only the TV's own: abort its check (`page.route('**/v1/licence/check', abort)`) and move `licence.first` back (licence-voucher-api.spec.ts).
  - An exempt TV has no Settings › Licence row, so abort the check before walking to it.
  - **74b's "a refund that locks at the next check" on `e2e:web` meets this.** Show the server's half by the token (not `licensed`, `seats` 0) and the lock with the stand-in.
- **Two TVs in one e2e:** `secondContext(browser)` passes `devices['Desktop Chrome']`, the 1920x1080 viewport and the project's `baseURL` explicitly. Give the second context its own `trackErrors` and close it in `finally`. Both pages take keys at once.
- **A lock answered while a TV onboards races `startWatching`'s focus checks** (the card takes the focus). Keep the stand-in's `next` at `null` while a TV onboards, then answer `locked` and call `checkLicence()`.
- **An equivalent mutant:** a guard whose case a later function also handles. Keep it for the type narrowing and name it in the script and the docs. Run a comment-only control mutant before reading fast e2e kills.
- **Heredocs:** a Python heredoc holding a backslash string broke again (a SyntaxError); the same script written with the Write tool ran. Patch and measuring scripts go through Write, then `python -I -X utf8 <file>`.
- **A busy-wait** (`bash -c 'until false…'`) hit the tool's timeout and moved to the background. To wait, use `timeout N tail -f /dev/null` with N under the call's timeout.

**Leg 233 (73b2b2), still true:**
- **Pinned lists the full suite finds:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches the hand-made session in `tools/engines/src/pairing.test.ts`. Run `pnpm typecheck` after the LAST source change of the leg.
- **A new button before "Close"** moves every `…/actions/N` an e2e presses: grep `e2e/` for the screen's `actions/` paths and button-list assertions.
- **A background full `pnpm test` gets reaped for memory.** Grep a reaped log for `FAIL`. In the foreground: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools/engines test packages/data packages/ui --maxWorkers=3` (each under 10 minutes).
- **`e2e:web` CORS proof:** `front.forwarded` keeps only method, path and status; the TV page reading the answers is the proof, plus the request's `origin` header.
- **`apps/web/.next`** must hold every route an `e2e:web` spec needs: check `apps/web/.next/server/app/v1/` and `pnpm build:web` when one is missing.

**Leg 232 (73b2b1) and earlier, still true:**
- **A route-dependent WHERE in `$queryRaw`** (no `Prisma.sql` in the repo): one boolean parameter, `AND (${!link}::boolean OR "purpose" = 'link')`. When an UPDATE gains a filter, the read that explains its refusal needs the same filter.
- **An eslint mutant's log line has no tail:** apply it once by hand to see the rule fire.
- **The licence worker's GETs** go with no headers (simple requests); its POSTs are preflighted (`content-type`).
- **Background mutation runs edit sources in place:** run nothing else on the worktree's code until `DONE`, then check `git status`.
- **Phone page mutants:** `pnpm build:web && playwright … --project=phone` as `['cmd', '/d', '/s', '/c', '<one command>']` with a one-word `-g`; `pnpm build:web` after the run.
- **The app hidden in e2e:** `setHidden(page, …)`; the pair stand-in's `session.polls` (the new TV's polls) and `session.linkReads` (a sender's reads).
- **The e2e walks:** the Licence page's third button (no seat) and the lock card's second open `licence-link`; then `remote.go('OK', 'licence-link/actions/0')` → `licence-join/field/0` for the typed code. Close is `licence/actions/3` with no seat; with a seat and a code: check, show, tvs, close. Your TVs' "Add a TV" is `licence-tvs/actions/0` on the kept code's list. The remove dialog: `buttons/0` Cancel, `buttons/1` Remove.
- **`e2e:web` specs** are listed in both Playwright configs; each takes its own front block (10.250–10.254 are used: the next takes `10.249.x.y`). Specs that run only under `pnpm e2e:web`: `backup-api`, `licence-voucher-api`, `licence-household-api`, `licence-seats-api`, `licence-link-api`, `licence-add-tv-api`, `licence-two-tvs-api`.
- **`front.forwarded`/`received` include the CORS preflight (OPTIONS):** filter by method. The e2e config server is the worker's: slice requests from the test's start; `households.clear()` where a test seeds them.
- **Licence types and records:** `LicenceResult` and `LicenceView` carry `household`; the household record is `kv` `licence.household`: `{code, key}` or a restore's `{code}`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Signals:** write two signals a computed reads in one `batch`; defer a navigator listener's push or pop by a microtask.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; canonical `bytes32`/`bytes16` test ids; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; Arabic TV catalog strings hold no Latin letters; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; no CSS `min()`/`max()` in main.js; probe new TV files for core-js injections (memory iptv-tv-bundle-polyfills).

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
- **CI takes about 19 minutes** (PR #270: 19m14s on the slowest job).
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
- **Leg 234's small calls** (reversible; RELAY 73c's "Built in leg 234" and 74a's "Split in leg 234"):
  - the stand-in answers a household's licence to its seated TVs; no answer and a status stay (the server down);
  - the `e2e:web` twin proves the server's half (no seat, not licensed) and leaves the lock to the stand-in and the server's test;
  - 74a split three ways, with licence.js's English words as the lever (the pairing screen as a lazy file in reserve).
- **Earlier legs' calls** stand as written in RELAY (leg 233's sender words, focus after a failure, "TV added" with "Done", a licence worker per poll; leg 231's `/v1/link` routes and the PIN for "Add a TV"; leg 232's preflight headers).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today: the list and removal need none; "Add a TV" asks it); 2. yes, when a PIN is set.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 99% (494.0 KB):** 74a1's lever comes before any more main-side words.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding: to Samsung's, "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?"; to the LG ticket, the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **73c, press these keys:** `pnpm exec playwright test e2e/licence-two-tvs.spec.ts --headed --workers=1`. Two windows, TV A and TV B, for each language order:
   - A: Settings › Licence › "Make a Lablo code", the code, then Your TVs with five TVs;
   - B: the lock card, "I already have a licence", a link code;
   - A: "Add a TV", B's code, "Send": both say the code has 5 TVs;
   - A removes "Living room TV"; B: "Show a new code"; A sends again: B's card closes, A says "TV added" and lists five TVs, B last;
   - A removes B; B's next check: the lock card again.
   - The screenshots are in `artifacts/screenshots/licence-two-tvs-*.png`.
3. **73b2b2:** `e2e/licence-add-tv.spec.ts --headed --workers=1`; **native read (Arabic):** the 20 strings after `licence.linkType` in `apps/tv/src/i18n/ar.ts` (`licence.linkTv` … `licence.addTvJoinFailed`).
4. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
5. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
6. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
7. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
8. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - on both TVs: the licence worker, the chip, licence.js's pages, the lock card, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs;
   - a typed Lablo code's scrypt time on each TV.
9. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
- **Eighty-nine CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidate 88 (leg 233):** after the last source change of a leg, run the full typecheck and every test file that pins a list the change extends, and when a background full run is cut short, read its partial log for failures before leaving the rest to CI.
  - **Candidate 89 (leg 234):** an `e2e:web` spec can't show a lock from the server: the bundled config has no locking rule, so the real server answers `exempt`. Prove the server's half by its token, and the lock with the stand-in and the server's own tests.
