# Lablo IPTV: relay leg 231 opening prompt (written by leg 230, 2026-12-01)

You are leg 231 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–229** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73a, 73b1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 690 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 230 (this one): step 73b2 refined and split; 73b2a built and committed, NOT merged.** The context check stopped the leg before mutation, the PR and CI. RELAY 73b2's "Refined in leg 230", 73b2a's "Built in leg 230", progress row 230.
  - **The split:** 73b2a = the new TV's link screen and the phone (done locally); 73b2b = a TV already in: Your TVs › "Add a TV" (next after 73b2a merges).
  - **No pairing move to a lazy file:** the link screen is licence.js's own state (`apps/tv/src/licence/screens/link.ts`, `LinkScreen.tsx`) driving a pair worker. It reuses main's `QrCode`, `groupedCode` (PairPage.tsx), `PAIR_CODES`, `STATUS_TRIES` (pair-state.ts), `PAIR_POLL_MS` and pair.css's classes: free for licence.js. main.js +0.4 KB.
  - **Protocol** (`packages/protocol/src/pairing.ts`): `PAIR_PURPOSES` = add, check, `link`; `PAIR_LINK_STATUSES` = `joined`, `unknown_code`, `full`, `elsewhere`, `join_failed`; `pairStatusFits` checks each purpose against its own list.
  - **Server** (`apps/web/src/server/pair.ts`) keeps and answers `link` (the `purpose` column is TEXT with no CHECK: no migration). The pair stand-in does the same.
  - **Pair worker** (`packages/data/src/pair-service.ts`): `open(base, 'link')` sends `purpose: 'link'`, link `&p=link`; a link session's `poll()` answers `{state: 'code', code}` through `openHouseholdLink` (never JSON); anything else is `unreadable`. pair-state treats a `code` answer as unreadable.
  - **The link screen** (`licence-link`): "Add this TV to your Lablo code", the short code + QR, the phone's steps, "Your phone then asks for your Lablo code". Buttons:
    - code/opening: "Type the Lablo code instead", Close;
    - unavailable: Try again, type; ended: "Show a new code", type;
    - joining: Close (the join goes on; its worker ends after the status);
    - failed: the join screen's notices; `full` → "See the TVs" (Your TVs for the received code), "Show a new code"; others → "Show a new code", type.
    - A join that works: status `joined`, the page's `joined` line, the screen closes (from the lock card, the card closes too).
    - One status per payload, tried up to `STATUS_TRIES` (2 s, 4 s); the worker ends after the last try.
  - **Entry points:** the lock card's `have` opens the link screen (`LockCardOptions.have`); Buy still opens the page. The page's `join` button reads "I have a Lablo code" (`licence.have`) and opens the link screen; without a host that pairs it opens 73b1's screen. `HouseholdHost` gained optional `pairing()` and `base`; main.tsx passes `dataEngine().pairing()` and `configRequest.base`. `LicenceFileOptions.platform` may carry `onLifecycle` (main passes the full platform).
  - **Phone page** (`apps/web/src/phone/`): `p=link` (and a typed code whose answer says `link`) shows a form with one field, `values.lablo` (`checkLink`: `readBackupCode`; problems `required`/`code`), sealed with `sealHouseholdLink` (`FlowDeps.sealLink`). The progress says "Adding it to your Lablo code…". The results:
    - "TV added" for `joined` (no button);
    - the failure title for the other four (with "Fix and send again", which keeps the typed code).
  - **Checks run:**
    - unit: full `pnpm test` 12,333 passed; lint; typecheck;
    - e2e: `licence-link.spec.ts` 3/3; licence seats/lock/link 13/13; `e2e:web` link-api + seats-api + `apps/web/e2e/phone.spec.ts` 15/15; text-fit 4/4 (the link screen's `licence-link` and `licence-link-full` at both sizes);
    - `build:tv`, `build:web` ok.
    - Sizes: **main.js 492.0 of 500 KB on Tizen (98%)**, webOS 476.4; licence.js 25.3; pair worker 108.8 of 150.
  - **Not run:** mutation; `verify:engines --self-test` (no list-row CSS changed: the link screen reuses pair.css); the full local `pnpm e2e`.
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 73** (grep `^- \[ \] 73\. `: 73b2's "Refined in leg 230", **73b2a** "Built in leg 230", **73b2b**, 73c); the last progress rows (229, 230).
2. **The code of 73b2a** (the diff `c283585..HEAD`, 3 commits: `f248a7b`, `24c7960`, `d406367`).
3. **Memory:** mutation-script-windows (with leg 228's "check each mutant is observable" and leg 229's "dead guards get removed, exit 124 after DONE"), iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-ui-test-gotchas, iptv-web-backend-gotchas, iptv-pairing-test-gotchas, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -6`: this handover's commit, `d406367` (RELAY note + row 230), `24c7960` (e2e), `f248a7b` (73b2a), `89190a3`, `1a8226b`;
   - `origin/main` = `c283585`; `origin/relay/iptv-20261101-214120` = `7fa7ca9` (an ancestor), so the push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Mutation of 73b2a**, the hand list written first. Model the script on `artifacts/mutate73b1.py` (imports `mutate63a.py`'s runner). Check each mutant is observable. Candidates:
   - protocol: `pairStatusFits`'s link list, the link branch;
   - server: `purposeOf`/`createPair` keeping `link`;
   - pair service: the `&p=link` suffix and body, the `session.link` branch (`openHouseholdLink` vs JSON), `unreadable` after a link that isn't a code;
   - pair-state: the `code` guard;
   - `link.ts`: `linkActions`, `linkStatus`, `PAIR_CODES` renewal, trouble on and off, `wait`'s retryMs, the status retries and `STATUS_TRIES`, `joinsOn` (the worker kept for a join's status), close while joining, `held`/"See the TVs", `type` popping first, hidden/visible;
   - licence-page: `join` → link when a host pairs; lock-card: `have`;
   - phone: `readFragment`'s `link`, `checkLink`'s two problems, `problemsFor`, the reducer's link `send`, `flows.send`'s link branch, `statusTitle` for `joined`, ProgressView's `ok`/no button for `joined`, `progress.receivedLink`.
   - Run unit mutants in chunks, e2e mutants (if any) away from XX:59.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `c283585..HEAD`; public; wait ~30 s; push; `gh pr create` (title "feat: step 73b2a, the link by pairing: the new TV's link screen and the phone"); wait ~25 s;
   - foreground waits of at most 540 s;
   - green: `gh pr merge N --merge`, then private at once. Red: private first, read the log (`##[error]` too); a known flake gets `gh run rerun <id> --failed` (public again);
   - then `git fetch`, `git merge --ff-only origin/main`, tick 73b2a (keep 73b2 and 73 open), fill the PR/merge into row 230 or a new row, commit.
5. **Then 73b2b** (if the leg is still light), refined first. The CORS question: the phone's three routes (`GET /v1/pair/:code`, `POST …/payload`, `GET …/status`) are same-origin on purpose (architecture.md's CORS line), and a preflight can't read the row. A likely shape: new TV routes `/v1/link/:code…` with `TV_CORS` that answer link rows only, reusing pair.ts's handlers. Then the licence worker's `link({base, pairCode})` and Your TVs › "Add a TV". Write the decision into ADR-016 §B and architecture.md.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit on `d406367`, `24c7960`, `f248a7b`, `89190a3`, `1a8226b`, `c283585` (= origin/main). All after `c283585` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows.
- **The relay run:** session 230 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (**built this leg, with 73b2a's server and phone page**), `apps/web/src/generated/prisma`, `dist/` (this leg's `build:tv`), `.cache/*`;
  - in `artifacts/`: `test73b2a.log`, `lint73b2a.log`, `typecheck73b2a.log`, `buildtv73b2a.log`, `buildweb73b2a.log`, `e2e73b2a-link.log`, `e2e73b2a-licence.log`, `e2eweb73b2a.log`, `textfit73b2a.log`;
  - screenshots `artifacts/screenshots/licence-link-{en,ar}-{code,unknown}.png`, `licence-link-en-full.png`, `phone-link-{form-en,joined-en,form-ar,unknown-ar}.png`, `text-fit/*-licence-link{,-full}.png`.
- **Docker:** `lablo-web-postgres-1` is up. Some node processes from e2e runs may linger.

## Verified vs not
- **Verified (leg 230, locally):**
  - the full unit suite, lint, typecheck, `build:tv`, `build:web`;
  - the new and touched e2e (stand-in and the real API) and the real phone page; text-fit 4/4.
- **Not verified:**
  - **mutation of 73b2a; CI; the merge;**
  - the full local `pnpm e2e` (CI runs it);
  - the link on a real TV (a phone scanning the TV's QR, scrypt's seconds there);
  - 73b1's list (the join/list/removal on a real TV), 73a's (the household made on a real TV, the PIN pad over licence.js), 72d's (the clock-jump watch), the voucher from the TV (74a);
  - earlier legs' lists:
    - on the TVs or the Chromium 68 walk: the lock card; the webOS Back from the card; "Watch" from My teams under the lock;
    - the native read of the Arabic strings;
    - outside parties: Paymentwall's real pingbacks; Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel;
    - the Samsung halves of 66g, 67e, 68g and 69g; 69h on a TV; the LG soaks;
    - the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates;
    - the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg (73b2a):**
- **The e2e walks now take the link screen first:** the page's third button (no seat) and the lock card's second open `licence-link`. To reach 73b1's typed-code screen: `remote.go('OK', 'licence-link/actions/0')`, then `remote.go('OK', 'licence-join/field/0')`. Its "type" pops the link screen first, so Back from the join screen lands on the page.
- **The scripted phone:** `phoneLinks(origin, code, lablo)` (`tools/engines/src/pair-phone.ts`) checks the session's purpose is `link`. The phone page's e2e fixture (`apps/web/e2e/support.ts`) gained `receiveLink()` (`receive()` parses JSON) and `tv('link')`.
- **The server's pairing row** is found by `codeHash` = b64url(sha256(code)), not `tokenHash`.
- **New `e2e:web` spec:** `licence-link-api.spec.ts`, listed in both Playwright configs. Its front's address block is `10.251.x.y` (73a's 10.253, 73b1's 10.252).
- **`apps/web/.next` must be rebuilt** (`pnpm build:web`) before `e2e:web` after server or phone-page changes.
- **Bash:** two heredocs in one Bash call (a python heredoc, then `cat > file <<'EOF'` with TS) failed to parse. Write scratch scripts and test files with the Write tool.

**Leg 229 (73b1), still true:**
- **The Licence page's buttons** (`licenceActions` = check, `householdActions(view)`, close). Close is:
  - `licence/actions/3` with no seat (make/add, join);
  - `actions/3` with a seat and a code;
  - `actions/2` with a seat and no code.
- **A failed create keeps its code:** its retry is "Add this TV" (`licence-add`).
- **`front.forwarded`/`received` include the CORS preflight (OPTIONS):** filter by `method === 'POST'`.
- **The e2e config server is the worker's:** slice requests from the test's start; `households.clear()` where a test seeds them.
- **The licence stand-in** keeps households (`seat(householdId, auth, sealedLabel)`), answers 404/401/409 as the server, and `join` answers joins.
- **ListRow** is fixed-height: `height: auto` where it holds two lines; run `verify:engines --self-test` after row CSS changes.
- **Text-fit flakes:** Follows' "add" `data-scan`, the resumed-player Back. Rerun the one test.
- **CI:** an artifact upload's `ECONNRESET` fails a job whose tests passed: `rerun --failed`.
- **Mutation:** remove dead guards rather than keep equivalent mutants; the runner may exit 124 after `DONE` (check `check` passes).

**Leg 228 and earlier, still true:**
- `LicenceResult` and `LicenceView` carry `household`; a literal one in tests needs it.
- The household record: `kv` `licence.household` holds `{code, key}` or a restore's `{code}`.
- A mutant must change what a test can see. Python heredocs turn `\\n` into a newline: write patch scripts with the Write tool, and use `chr(92)`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers); never judge a text-fit run or a mutant at XX:59.
- **Signals and the navigator:** write two signals a computed reads in one `batch`; defer a navigator listener's push or pop by a microtask.
- **Specs:** `backup-api`, `licence-voucher-api`, `licence-household-api`, `licence-seats-api` and now `licence-link-api` run only under `pnpm e2e:web`.
- **Test values:** pin timeouts, caps, intervals and storage keys by value. Canonical `bytes32`/`bytes16` test ids.
- **Escapes:** Write, Edit and Bash decode backslash-u escapes. Arabic TV catalog strings have no Latin letters. No team, league or broadcaster names. Run vitest from the repo root.
- **Main-safe code at Chromium 68:**
  - none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`;
  - no CSS `min()`/`max()` in main.js;
  - probe new TV files for core-js injections.

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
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
- **Leg 230's calls (73b2a; reversible until step 34; RELAY 73b2's "Refined in leg 230"):**
  - 73b2 split into 73b2a (the new TV and the phone) and 73b2b (a TV already in);
  - the pairing screen stays in main; the link screen is licence.js's own;
  - a link's five statuses (`joined`, `unknown_code`, `full`, `elsewhere`, `join_failed`);
  - the page's join button now reads "I have a Lablo code" and opens the link screen; the lock card's "I already have a licence" opens the link screen too (Buy still opens the page until 74a);
  - a failed join offers "Show a new code" (one status per payload), with "See the TVs" for a full code;
  - the phone's "joined" result has no button; the failures keep "Fix and send again".
- **For 73b2b:** how the TV already in reaches the phone's same-origin routes (new TV-CORS routes for link rows only is the likely answer).
- **Earlier legs' calls** (73b1's, 73a's, 72a–72d's and before) stand as written in RELAY.
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today: removal needs none); 2. yes, when a PIN is set.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; steps 73, 73b and 73b2 stay open until 73b2b and 73c.
- **main.js at 98% (492.0 KB):** the pairing screen (10.7 KB) is still the lever to move to a lazy file before more main-side code. The English catalog lives in main.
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
   - a phone's unknown code ("No TVs use this code", "Show a new code");
   - then the household's code: the card goes, the TV licensed;
   - from Settings › Licence, "I have a Lablo code" with a full code: "See the TVs", one removed, joined.
   - Screenshots: `artifacts/screenshots/licence-link-*.png`. The phone page's: `phone-link-*.png` (`pnpm e2e:web` runs it).
   - Native read (Arabic):
     - the TV's five `licence.*` strings after `licence.removeFailed` (`licence.have` … `licence.linkType`);
     - the phone page's `link.*`, `field.lablo*`, `progress.receivedLink` and `done.joined…done.join_failed` in `apps/web/src/phone/catalog.ts`.
3. **73b1, press these keys:** `pnpm exec playwright test e2e/licence-seats.spec.ts --headed --workers=1` (it now passes the link screen on the way to "Type a Lablo code").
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
