# Lablo IPTV: relay leg 233 opening prompt (written by leg 232, 2026-12-01)

You are leg 233 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–231** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73a, 73b1, 73b2a. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 700 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 232 (this one): step 73b2b1 built, mutated and merged.** PR #268 merged as `248dfc4`, 9/9 checks on the first run.
  - **Server:** `GET /v1/link/:code`, `POST /v1/link/:code/payload`, `GET /v1/link/:code/status`.
    - They run the phone's three handlers in `apps/web/src/server/pair.ts` with `link = true`.
    - Only a link's session is visible: `codeRow` hides other purposes' rows, and the payload's UPDATE adds `AND (${!link}::boolean OR "purpose" = 'link')`. An add's or a check's session answers 404 (never 409) and stays unfilled. `codeRefusal(…, link)` applies the same filter.
    - `TV_CORS` on every answer (404/409/429/503 too); `OPTIONS` preflights (`GET`; `POST, content-type`); the phone's rate limits, shared with its routes.
    - Route files are under `apps/web/src/app/v1/link/[code]/`.
  - **The stand-in** (`tools/engines/src/pair-stand-in.ts`) answers `/v1/link/…` (`LINK_PATH`, routed by `standInPath` in both servers): link sessions only, with CORS.
  - **The licence worker** (`packages/data/src/licence-service.ts`):
    - `link({base, pairCode})` reads the kept code (a restore's `{code}` too), does `GET /v1/link/<code>`, seals the code with `sealHouseholdLink(code, tvPk)` and posts it by hand to `…/payload`.
    - `linkProgress({base, pairCode})` returns `open`/`sent`/`received`/`ended`, `done` with the status, or `failed` with why.
    - RPCs `link` and `linkProgress`; types `LicenceLinkRequest`, `LicenceLinkResult`, `LicenceLinkFailure`, `LicenceLinkProgress` from `@lablo/data/client`.
  - **`@lablo/protocol/pairing`:** a new subpath (package.json `exports` and the eslint entry-point list), so the licence worker stays off protocol's index.
  - **Docs:** ADR-016 §B ("Built in step 73b2b1"); architecture.md (the CORS line: seven TV routes, the route table, "Built in step 73b2b1"); runbook web.md.
  - **Gates:**
    - tests first: `apps/web/test/link.web.test.ts` 15, the stand-in's 4, the worker's 8 plus the RPC, the bundled worker in a Chromium 68 realm;
    - `test:web` 284 passed; data/protocol/engines/web unit tests 2,514; root `test/` 1,586; lint and typecheck green;
    - mutation **79/79** (`artifacts/mutate73b2b1.py`: 49 unit, 29 server, 1 lint).
  - **Sizes:** licence worker 116.4 of 150 KB (+4.3); main.js unchanged (492.0 of 500 on Tizen).
  - **RELAY:** 73b2b1 ticked; progress row 232; 73b2b2 gained "What 73b2b1 left for it (leg 232)". No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (1, 2, 7);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 73** (grep `^- \[ \] 73\. `): 73b2b's "Refined in leg 231" (**the screen's design: "Your TVs › Add a TV"**), **73b2b2** with "What 73b2b1 left for it (leg 232)", 73c;
   - the last progress rows (231, 232).
2. **The code 73b2b2 builds on:**
   - `apps/tv/src/data/engine.ts`: `licenceSeats`/`licenceRemoveSeat` (about line 832) are the pattern for `licenceLink`/`licenceLinkProgress`;
   - `apps/tv/src/main.tsx` about line 785: licence.js's host (`seats`, `remove`, `pairing`, `base`): add `link`/`linkProgress` there, kept small;
   - licence.js: `apps/tv/src/licence/screens/household.ts` (the host interface), `seats.ts` and `SeatsScreens.tsx` (Your TVs, its actions; "Add a TV" goes before Close, only for the kept code's list), `licence-page.ts` (how "Show the Lablo code" asks the parental PIN), `link.ts` and `LinkScreen.tsx` (the link statuses' words, `joinNotice`, the link screen's lines: it gains the TV line), the join screen's own-keyboard field (73b1's `licence-join`);
   - `apps/tv/src/lazy/licence-file.ts`; the catalogs (`en.ts` lives in main; the Arabic in ar.js);
   - the typed pairing code: the phone's `normalizeCode` (`apps/web/src/phone/code.ts`) is the reading to copy into licence.js (the TV never typed a pairing code before; the worker throws a `TypeError` on anything but 8 upper-case Crockford characters);
   - e2e: `e2e/licence-seats.spec.ts`, `e2e/licence-link.spec.ts`, `e2e/licence-link-api.spec.ts` (`e2e:web`), `e2e/text-fit.spec.ts`, `e2e/config-server.ts` (the stand-in), `tools/engines/src/pair-phone.ts`.
3. **Memory:**
   - iptv-ui-test-gotchas (legs 228–231), iptv-pairing-test-gotchas, iptv-own-keyboard-gotchas, iptv-text-fit-check;
   - iptv-tv-bundle-polyfills (main.js at 98%), iptv-store-build-test-copy (lazy files);
   - mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `05acf00` (73b2b1's tick, row 232), `248dfc4` (PR #268's merge = origin/main), `5eca124`, `0263f39`;
   - `origin/relay/iptv-20261101-214120` = `5eca124` (an ancestor), so the push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 73b2b2** (Standard done: refine first, write what changed into the step, tests first):
   - `DataEngine.licenceLink`/`licenceLinkProgress`, each in a licence worker of its own (as `licenceSeats`); the host's `link`/`linkProgress` (main.tsx). **main.js is at 492.0 of 500 KB:** the new screen's English strings land in main (en.ts). Expect about +1.5 KB. If it doesn't fit, the lever is moving the pairing screen (10.7 KB) to a lazy file.
   - Your TVs › "Add a TV" (only for the kept code's list), behind the parental PIN when one is set, then `licence-add-tv`:
     - the steps line and the own keyboard's 8-character field (upper case, groups of four, left to right);
     - "Send", then "Waiting for the TV…" while polling `linkProgress` every `PAIR_POLL_MS` until `done` or `ended` (`failed` keeps polling);
     - `joined` reloads the list and runs `checkNow()`;
     - the failure words from 73b2b's refinement.
   - The link screen's TV line ("Or on a TV that's on the code: Settings › Licence › Your TVs › Add a TV").
   - **e2e** (stand-in, en and ar): the test opens a link session itself (`POST /v1/pair` with `purpose: 'link'` and its own box key pair). The TV under test, already on a code, sends to it. The session's `posted` payload must open (`openHouseholdLink`) to the TV's code with the test's secret key, and the status the test reports must show.
   - **`e2e:web`:** the real API from the TV's origin (the CORS answers), with no plaintext in the row or the requests. Use a new front address block (`10.254.x.y`): 10.251–10.253 are taken.
   - **Text-fit** for the new screen's views at both text sizes. A "press these keys" list for Omar.
   - **Mutation** (hand list first, modelled on `artifacts/mutate73b2b1.py` and `mutate73b2a.py`), then the PR, CI and the merge.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `248dfc4..HEAD`; make the repo public; wait ~30 s; push; `gh pr create`; wait ~25 s;
   - waits in the background (a loop until no check is pending);
   - green: `gh pr merge N --merge`, then private at once;
   - red: private first, read the log (`##[error]` too); a known flake gets `gh run rerun <id> --failed` (public again);
   - then `git fetch`, `git merge --ff-only origin/main`, tick 73b2b2, then 73b2b, 73b2 and 73b (keep 73 open for 73c), add a progress row, commit.
5. **Then 73c** (two TVs in e2e) only if the leg is still light (unlikely).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `05acf00`, `248dfc4` (= origin/main), `5eca124`, `0263f39`. The two after `248dfc4` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows.
- **The relay run:** session 232 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next`, `apps/web/src/generated/prisma`, `dist/` (leg 230's `build:tv`), `.cache/*`;
  - in `artifacts/`: `mutate73b2b1.py`, `mutate73b2b1-{unit,web,lint}.log`, `typecheck73b2b1*.log`, `lint73b2b1.log`, `testweb73b2b1.log`, `unit73b2b1.log`, `roottest73b2b1.log`, plus leg 231's and 230's files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 73b2b1, by CI 9/9 (PR #268), mutation 79/79 and the local gates above;
  - 73b2a, by CI 9/9 (PR #267) and mutation 115/115.
- **Not verified:**
  - 73b2b2 (not built): no TV calls the link routes yet;
  - the link on a real TV (a phone scanning the TV's QR, scrypt's seconds there);
  - 73b1's list (the join, the list and the removal on a real TV), 73a's (the household made on a real TV, the PIN pad over licence.js), 72d's (the clock-jump watch), and the voucher from the TV (74a);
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
- **A route-dependent WHERE in `$queryRaw`** (the repo has no `Prisma.sql`): use one boolean parameter, `AND (${!link}::boolean OR "purpose" = 'link')`. When an UPDATE gains a filter, the read that explains its refusal (404 vs 409) needs the same filter, or a 409 says the filtered row exists.
- **An eslint mutant's log line has no tail:** the runner's tail grep finds no failed/passed line. Apply it once by hand to see the rule fire.
- **A server mutant against the test database** (`vitest -c vitest.web.config.ts` with two files) takes about 10 s.
- **Mutation left-outs, named in the script's docstring:**
  - the stand-in's `codeRefusal` `session === undefined` line (dead);
  - `link()`'s `db.close()` (tests close every database);
  - `linkFailure`'s fallback for failures the transport never gives;
  - the shared rate scopes (pinned by pair.web.test.ts).
- **The licence worker's GETs** go with no headers (simple requests, no preflight); its POSTs are preflighted (`content-type`).
- **Background mutation runs edit sources in place:** run nothing else on the worktree's code until `DONE`, then check `git status` shows the sources restored.

**Leg 231 (73b2a), still true:**
- **Phone page mutants are quick.** Each `pnpm build:web && playwright … --project=phone` mutant takes 19–25 s.
  - Run them as `['cmd', '/d', '/s', '/c', '<one command string>']` with a one-word `-g`.
  - Run `pnpm build:web` after the run.
- **A zone-count mutant survives** when every view a test reaches has the zone's pushed count: test a view with another count.
- **The app hidden in e2e:** `setHidden(page, …)` in `licence-link.spec.ts`; the pair stand-in's `session.polls` counts the TV's polls.
- **Link screen facts:**
  - A join that works pops only its own screen.
  - A pair status answered 200 ends the worker's session.
  - "Show a new code" after a failed join reuses the worker.
- **The e2e walks take the link screen first.** The page's third button (no seat) and the lock card's second open `licence-link`. To reach 73b1's typed-code screen: `remote.go('OK', 'licence-link/actions/0')`, then `remote.go('OK', 'licence-join/field/0')`.
- **The scripted phone:** `phoneLinks(origin, code, lablo)` (`tools/engines/src/pair-phone.ts`). The phone page's e2e fixture (`apps/web/e2e/support.ts`) has `receiveLink()` and `tv('link')`.
- **The server's pairing row** is found by `codeHash` = b64url(sha256(code)).
- **`e2e:web` specs** are listed in both Playwright configs. `apps/web/.next` must be rebuilt (`pnpm build:web`) before `e2e:web` after server or phone-page changes.
- **Bash:** two heredocs in one Bash call fail to parse. Write scratch scripts and test files with the Write tool.

**Leg 229 (73b1) and earlier, still true:**
- **The Licence page's buttons:** Close is `licence/actions/3` with no seat; `actions/3` with a seat and a code; `actions/2` with a seat and no code. A failed create keeps its code: its retry is "Add this TV".
- **`front.forwarded`/`received` include the CORS preflight (OPTIONS):** filter by `method === 'POST'`.
- **The e2e config server is the worker's:** slice requests from the test's start; `households.clear()` where a test seeds them.
- **ListRow** is fixed-height: use `height: auto` where it holds two lines, and run `verify:engines --self-test` after row CSS changes.
- **Licence types and records:**
  - `LicenceResult` and `LicenceView` carry `household`;
  - the household record is `kv` `licence.household`: `{code, key}` or a restore's `{code}`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Signals:** write two signals a computed reads in one `batch`, and defer a navigator listener's push or pop by a microtask.
- **Specs that run only under `pnpm e2e:web`:** `backup-api`, `licence-voucher-api`, `licence-household-api`, `licence-seats-api`, `licence-link-api`.
- **Tests:**
  - pin timeouts, caps, intervals and storage keys by value;
  - use canonical `bytes32`/`bytes16` test ids;
  - a mutant must change what a test can see.
- **Escapes and text:**
  - Write, Edit and Bash decode backslash-u escapes;
  - Arabic TV catalog strings hold no Latin letters;
  - no team, league or broadcaster names;
  - run vitest from the repo root.
- **Main-safe code at Chromium 68:**
  - none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`;
  - no CSS `min()`/`max()` in main.js;
  - probe new TV files for core-js injections.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
- **CI takes about 19 minutes.**
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59, and an artifact upload's ECONNRESET.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 231's calls** (73b2b; reversible until step 34; RELAY 73b2b's "Refined in leg 231"), now built for 73b2b1:
  - the new routes `/v1/link/:code…` serve link rows only (rather than opening the phone's routes to the TV's origin);
  - "Add a TV" asks the parental PIN when one is set;
  - the sender's failures are `unknown`, `used` and `rate`; progress adds `ended`.
- **Leg 232's small calls** (reversible):
  - the link GET routes' preflight allows `authorization, content-type` (as the pair poll's);
  - `linkProgress` adds `failed` (a poll that couldn't be read; the screen keeps polling);
  - `@lablo/protocol/pairing` is a new subpath.
- **Earlier legs' calls** stand as written in RELAY.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today: removal needs none); 2. yes, when a PIN is set. ("Add a TV" will ask it either way.)
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - step 69 is open for 69g;
  - steps 73, 73b, 73b2 and 73b2b stay open until 73b2b2 (and 73 until 73c).
- **main.js at 98% (492.0 KB):** 73b2b2's main-side code must stay small; the pairing screen (10.7 KB) is the lever.
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages (Samsung);
  - the extras test's real timers; text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding:
   - to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?";
   - to the LG ticket: the Paymentwall `email` and `uid` questions.
   - **The Samsung Partner application was due today (1 Dec).**
2. **73b2b1 has no screen yet.** It is covered by the tests above. Its keys come with 73b2b2.
3. **73b2a, press these keys:** `pnpm exec playwright test e2e/licence-link.spec.ts --headed --workers=1`. It shows:
   - the lock card → "I already have a licence" → the link screen (a code and its QR);
   - a phone's unknown code, then the household's code: the card goes;
   - from Settings › Licence, "I have a Lablo code": the app hidden and shown, then a full code: "See the TVs", one TV removed, joined.
   - **Native read (Arabic):**
     - the TV's five `licence.*` strings after `licence.removeFailed` (`licence.have` … `licence.linkType`);
     - in `apps/web/src/phone/catalog.ts`: `link.*`, `field.lablo*`, `progress.receivedLink` and `done.joined…done.join_failed`.
4. **73b1:** `pnpm exec playwright test e2e/licence-seats.spec.ts --headed --workers=1`.
5. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed`).
6. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
7. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
8. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - on both TVs: the licence worker, the chip, licence.js's pages, the lock card, the link screen (a real phone scanning the QR) and "Add a TV" once built;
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
- **Eighty CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidate 80 (leg 225):** before a PR, grep all of `e2e/` (including the `e2e:web` specs) for what the change touches, because a full local `pnpm e2e` isn't run.
  - **Candidate 81 (leg 226):** in a test that asserts something never happens, first prove the recorder catches it when it does happen.
  - **Candidate 82 (leg 227):** a test that pins time must move every clock the code under test reads (main and its workers), and show the move reached each one.
  - **Candidate 83 (leg 228):** before a mutation run, check each mutant changes something a named test can observe; rewrite or drop the ones that don't.
  - **Candidate 84 (leg 229):** a status line or button that depends on a past action must also be checked against the view after a later change (this TV removed, a failed create's kept code): drive the e2e through the follow-on state, not only the happy path.
  - **Candidate 85 (leg 230):** when the relay's context check stops a leg mid-step, commit what passes, write the step's remaining gates (mutation, CI, merge) into RELAY and the handover, and leave the step unticked.
  - **Candidate 86 (leg 231):** wiring passed through two layers (a platform's hidden and shown into a lazy file's screen) needs one e2e check of the effect, since unit tests of each layer pass with the wire cut.
  - **Candidate 87 (leg 232):** when a write gains a filter (an UPDATE's WHERE that hides some rows from a caller), every read that explains that write's refusal must apply the same filter, and a test must show the hidden row's refusal reads exactly as an unknown one (404, not 409).
