# Lablo IPTV: relay leg 232 opening prompt (written by leg 231, 2026-12-01)

You are leg 232 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–230** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73a, 73b1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 700 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 231 (this one): step 73b2a finished and merged; 73b2b refined and split.** RELAY 73b2a ("Done in leg 231"), 73b2b's "Refined in leg 231", 73b2b1, 73b2b2, progress row 231.
  - **73b2a merged:** PR #267 as `bad1191`, 9/9 checks on the first run.
    - Mutation 115/115 killed: 105 unit, 5 TV e2e, 5 phone page. The list is `artifacts/mutate73b2a.py`, gitignored like every mutation script.
    - Tests were added first so each mutant is observable:
      - the link screen: renewal counts, a poll answered after Close, hidden while a poll runs, a second opening over the screen, Back from a failed join, a join under another screen, the joining view's one button;
      - the pair worker refuses a status after an unreadable link;
      - `e2e/licence-link.spec.ts` hides the app (the poll stops) and shows it (one poll at once);
      - the phone's joined result has no "new code" line, and the problem text shows the code's length (26).
    - `link.ts` lost two dead conditions:
      - `show()` checks only the kind (each kind has one button count);
      - a code that came no longer resets the count.
  - **73b2b refined** (decisions in RELAY, reversible until step 34):
    - **New TV routes** `GET /v1/link/:code`, `POST /v1/link/:code/payload`, `GET /v1/link/:code/status`:
      - `TV_CORS` and an `OPTIONS` preflight on each;
      - link rows only: another purpose's row answers 404, and the payload's UPDATE gains `AND "purpose" = 'link'`;
      - rate limits as the phone's (`code` for the key and the payload, `phone` for the status);
      - `/v1/pair/:code…` stays same-origin.
    - **The licence worker** gets `link({base, pairCode})` (the kept code's text, sealed with `sealHouseholdLink`) and `linkProgress`.
    - **Your TVs › "Add a TV"** asks the parental PIN when one is set, then opens `licence-add-tv`.
    - **Split:** **73b2b1** (routes, stand-in, worker, docs) and **73b2b2** (the engine and host, the screen, e2e, `e2e:web`, text-fit).
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions" (1, 2, 7);
   - the "Standard done" block (phase 11) with its "No TV checks for now" line;
   - **step 73** (grep `^- \[ \] 73\. `): 73b2's "Refined in leg 230", **73b2b's "Refined in leg 231"**, **73b2b1**, 73b2b2, 73c;
   - the last progress rows (230, 231).
2. **The code 73b2b1 builds on:**
   - `apps/web/src/server/pair.ts`: `pairTvKey`, `postPairPayload`, `pairProgress`, `limited`, `pairRoute`, `purposeOf`;
   - `apps/web/src/server/http.ts`: `TV_CORS`, `preflight`;
   - the route files under `apps/web/src/app/v1/pair/[code]/` and `apps/web/src/app/v1/pair/s/[sid]/` (the TV's routes show how an `OPTIONS` export looks);
   - `apps/web/test/pair.web.test.ts`;
   - `tools/engines/src/pair-stand-in.ts` and its test;
   - `packages/data/src/licence-service.ts`: the `seats`/`remove` RPCs, `named()`, the household record;
   - `@lablo/crypto`'s `sealHouseholdLink`;
   - `@lablo/protocol`'s `pairTvKeyResponseSchema`, `pairProgressResponseSchema`, `pairCode`;
   - architecture.md's pairing CORS line (grep "The TV's four routes answer any origin"); ADR-016 §B.
3. **Memory:**
   - mutation-script-windows (leg 231: phone mutants are quick; a zone count needs a view with another count);
   - iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt;
   - iptv-web-backend-gotchas (CORS, rate keys, `$queryRaw`, the adapter's shapes);
   - iptv-ui-test-gotchas, iptv-pairing-test-gotchas, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `4d614c4` (the 73b2b split), `e33541c` (73b2a's tick, row 231), `bad1191` (PR #267's merge = origin/main), `17bd5c4`;
   - `origin/relay/iptv-20261101-214120` = `17bd5c4` (an ancestor), so the push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 73b2b1**, tests first:
   - **Server:**
     - a `link` option on `pairTvKey`, `postPairPayload` and `pairProgress`: link rows only, `TV_CORS` on every answer including 404, 429 and 503 (`pairRoute`'s `headers` argument);
     - route files `apps/web/src/app/v1/link/[code]/route.ts` (GET, OPTIONS), `…/payload/route.ts` (POST, OPTIONS), `…/status/route.ts` (GET, OPTIONS);
     - database tests: link rows only, CORS on every answer, the preflights, the purpose filter in the UPDATE (an add's row stays unfilled), rate limits.
   - **The stand-in:** `/v1/link/…` with CORS, link sessions only.
   - **The licence worker** (`packages/data`): `link` and `linkProgress` with the client's types and `licenceHandlers`. Tests on a scripted transport:
     - no code kept → `refused`, nothing sent; a restore's `{code}` is enough;
     - the posted box opens to the kept code with the TV's key (`openHouseholdLink`);
     - `purpose` not `link` → `unknown`; 404 → `unknown`; 409 → `used`; 429 → `rate`;
     - a pair code that isn't 8 Crockford characters throws before anything is sent;
     - progress `open`/`sent`/`received`/`done`/`ended`.
   - **Docs:** ADR-016 §B and architecture.md's CORS line (seven TV routes).
   - **Gates:** mutation (hand list first, modelled on `artifacts/mutate73b2a.py`); lint, typecheck, the touched tests and `test:web`; then the PR and CI.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `bad1191..HEAD`; make the repo public; wait ~30 s; push; `gh pr create`; wait ~25 s;
   - foreground waits of at most 570 s;
   - green: `gh pr merge N --merge`, then private at once;
   - red: private first, read the log (`##[error]` too); a known flake gets `gh run rerun <id> --failed` (public again);
   - then `git fetch`, `git merge --ff-only origin/main`, tick 73b2b1 (keep 73b2b, 73b2, 73b and 73 open), add a progress row, commit.
5. **Then 73b2b2** only if the leg is still light (it probably isn't: 73b2b1 is a full leg).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `4d614c4`, `e33541c`, `bad1191` (= origin/main), `17bd5c4`. The three after `bad1191` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows.
- **The relay run:** session 231 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (rebuilt clean after the phone mutants), `apps/web/src/generated/prisma`, `dist/` (leg 230's `build:tv`), `.cache/*`;
  - in `artifacts/`: `mutate73b2a.py`, `mutate73b2a-{unit,e2e,phone}.log`, `e2e73b2a-link2.log`, `buildweb73b2a-2.log`, `lint73b2a-2.log`, `typecheck73b2a-2.log`, plus leg 230's logs and screenshots.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 73b2a, by CI 9/9 (PR #267) and mutation 115/115;
  - locally: lint, typecheck, `build:web`, the link e2e 3/3, the phone page's link 2/2.
- **Not verified:**
  - 73b2b (not built);
  - the link on a real TV (a phone scanning the TV's QR, scrypt's seconds there);
  - 73b1's list (the join, list and removal on a real TV), 73a's (the household made on a real TV, the PIN pad over licence.js), 72d's (the clock-jump watch), the voucher from the TV (74a);
  - earlier legs' lists:
    - on the TVs or the Chromium 68 walk: the lock card; the webOS Back from the card; "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - outside parties: Paymentwall's real pingbacks; Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **Phone page mutants are quick now.** Each `pnpm build:web && playwright … --project=phone` mutant took 19–25 s.
  - Run them as `['cmd', '/d', '/s', '/c', '<one command string>']` with a one-word `-g Lablo`: inner quotes don't survive cmd.
  - Run `pnpm build:web` after the run: the last mutant's build stays in `.next`.
- **A zone-count mutant survives** when every view a test reaches has the zone's pushed count: test a view with another count (RIGHT on a one-button view stays on index 0).
- **The app hidden in e2e:** `setHidden(page, …)` (`document.hidden` + `visibilitychange`) in `licence-link.spec.ts`. The pair stand-in's `session.polls` counts the TV's polls: none in 5 s while hidden, one at once when shown.
- **Link screen facts:**
  - A join that works pops only its own screen: under another screen, the link screen stays in the stack.
  - A pair status answered 200 ends the worker's session (`PairService.close()`). "Show a new code" after a failed join reuses the worker. A status retry after a new code goes to the new session and is refused (an accepted edge).
- **Mutation left-outs, written in the script's docstring:** `openCode`'s `seq += 1`, `held = null`, `stopNav`, the `statusRunning` reset, and the `screen.open` guards (equivalent or unobservable; kept as defensive code).

**Leg 230 (73b2a), still true:**
- **The e2e walks take the link screen first:** the page's third button (no seat) and the lock card's second open `licence-link`. To reach 73b1's typed-code screen: `remote.go('OK', 'licence-link/actions/0')`, then `remote.go('OK', 'licence-join/field/0')`. Its "type" pops the link screen first.
- **The scripted phone:** `phoneLinks(origin, code, lablo)` (`tools/engines/src/pair-phone.ts`) checks the session's purpose is `link`. The phone page's e2e fixture (`apps/web/e2e/support.ts`) has `receiveLink()` and `tv('link')`.
- **The server's pairing row** is found by `codeHash` = b64url(sha256(code)), not `tokenHash`.
- **`e2e:web` specs** are listed in both Playwright configs. Front address blocks: `10.251.x.y` (73b2a), 10.252 (73b1), 10.253 (73a). Use a new block for 73b2b2.
- **`apps/web/.next` must be rebuilt** (`pnpm build:web`) before `e2e:web` after server or phone-page changes.
- **Bash:** two heredocs in one Bash call failed to parse. Write scratch scripts and test files with the Write tool.

**Leg 229 (73b1), still true:**
- **The Licence page's buttons** (`licenceActions` = check, `householdActions(view)`, close). Close is:
  - `licence/actions/3` with no seat;
  - `actions/3` with a seat and a code;
  - `actions/2` with a seat and no code.
- **A failed create keeps its code:** its retry is "Add this TV" (`licence-add`).
- **`front.forwarded`/`received` include the CORS preflight (OPTIONS):** filter by `method === 'POST'`.
- **The e2e config server is the worker's:** slice requests from the test's start; `households.clear()` where a test seeds them.
- **ListRow** is fixed-height: `height: auto` where it holds two lines; run `verify:engines --self-test` after row CSS changes.
- **Mutation:** remove dead guards rather than keep equivalent mutants; the runner may exit 124 after `DONE` (check `check` passes).

**Leg 228 and earlier, still true:**
- `LicenceResult` and `LicenceView` carry `household`; a literal one in tests needs it.
- The household record: `kv` `licence.household` holds `{code, key}` or a restore's `{code}`.
- A mutant must change what a test can see. Python heredocs turn `\\n` into a newline: write patch scripts with the Write tool, and use `chr(92)`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers); never judge a text-fit run or a mutant at XX:59.
- **Signals and the navigator:** write two signals a computed reads in one `batch`; defer a navigator listener's push or pop by a microtask.
- **Specs:** `backup-api`, `licence-voucher-api`, `licence-household-api`, `licence-seats-api` and `licence-link-api` run only under `pnpm e2e:web`.
- **Test values:** pin timeouts, caps, intervals and storage keys by value. Canonical `bytes32`/`bytes16` test ids.
- **Escapes:** Write, Edit and Bash decode backslash-u escapes. Arabic TV catalog strings have no Latin letters. No team, league or broadcaster names. Run vitest from the repo root.
- **Main-safe code at Chromium 68:**
  - none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`;
  - no CSS `min()`/`max()` in main.js;
  - probe new TV files for core-js injections.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
- **CI takes about 19 minutes now:** `verify (e2e 2/2)` took 18m13s on PR #267; media 14m27s.
- **Known flakes:** `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back, text-fit at XX:59, an artifact upload's ECONNRESET.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e; a Bash call is capped at 10 minutes.
- Before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`. Python needs `newline=""` and `python -X utf8`. No `jq` (use `gh --jq`).

## Working rules
- **Git:** never call EnterWorktree; use `git -C "<wt>"` and absolute paths. Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- **Publish-safe repo:** no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red from the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs Omar's one-word OK; a local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need his direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 231's calls** (73b2b; reversible until step 34; RELAY 73b2b's "Refined in leg 231"):
  - new routes `/v1/link/:code…` for link rows only, rather than opening the phone's routes to the TV's origin;
  - "Add a TV" asks the parental PIN when one is set (it gives another TV the code, as "Show the Lablo code" does);
  - the sender's failures `unknown`, `used`, `rate`, and progress `ended`;
  - the split into 73b2b1 and 73b2b2.
- **Earlier legs' calls** (73b2a's, 73b1's, 73a's, 72a–72d's and before) stand as written in RELAY.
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
  - steps 73, 73b, 73b2 and 73b2b stay open until 73b2b1, 73b2b2 and 73c.
- **main.js at 98% (492.0 KB):** 73b2b2's main-side code must stay small. The pairing screen (10.7 KB) is still the lever to move to a lazy file if it doesn't fit.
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
   - **The Samsung Partner application was due 1 Dec.**
2. **73b2a, press these keys:** `pnpm exec playwright test e2e/licence-link.spec.ts --headed --workers=1`. It shows:
   - the lock card → "I already have a licence" → the link screen (a code and its QR);
   - a phone's unknown code ("No TVs use this code", "Show a new code"), then the household's code: the card goes, the TV is licensed;
   - from Settings › Licence, "I have a Lablo code": the app hidden and shown, then a full code: "See the TVs", one TV removed, joined.
   - Screenshots: `artifacts/screenshots/licence-link-*.png`; the phone page's `phone-link-*.png` (`pnpm e2e:web` runs it).
   - **Native read (Arabic):**
     - the TV's five `licence.*` strings after `licence.removeFailed` (`licence.have` … `licence.linkType`);
     - in `apps/web/src/phone/catalog.ts`: `link.*`, `field.lablo*`, `progress.receivedLink` and `done.joined…done.join_failed`.
3. **73b1, press these keys:** `pnpm exec playwright test e2e/licence-seats.spec.ts --headed --workers=1`.
4. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed`).
5. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
6. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
7. **On the real TVs after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86);
   - the licence worker, the chip, licence.js's pages, the lock card and the link screen (a real phone scanning the QR) on both TVs;
   - a typed Lablo code's scrypt time on each TV.
8. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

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
- **Seventy-nine CLAUDE.md gaps wait for his word:**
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
