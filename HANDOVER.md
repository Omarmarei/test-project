# Lablo IPTV: relay leg 234 opening prompt (written by leg 233, 2026-12-01)

You are leg 234 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–232** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72, 73a, 73b1, 73b2a, 73b2b1. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 700 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 233 (this one): step 73b2b2 built, mutated and merged.** PR #269 merged as `8b7f401`, 9/9 checks on the first run. With it 73b2b, 73b2 and **73b** are ticked; **step 73 stays open for 73c**.
  - **Your TVs › "Add a TV"** (before "Close"; after "Try again" on a failed list), only on the kept code's list (`tvs.open(null)`), only with a host that has `link` and `linkProgress`. It asks the parental PIN when one is set (`host.hasPin`/`host.ask`); the screen opens only if the list is still on top.
  - **`licence-add-tv`** (licence.js: `apps/tv/src/licence/screens/add-tv.ts`, `AddTvScreen.tsx`):
    - phases `typing` → `sending` → `waiting` → `added`; the field `licence-add-tv-code` (own keyboard, `codeTyped`: upper case, groups of four, `dir="ltr"`), button "Send" (`licence-add-tv-send`), "Close" while sending/waiting, "Done" when added;
    - `readLinkCode` reads as the phone's `normalizeCode` (spaces, dashes dropped; I, L → 1; O → 0; `/^[0-9A-HJKMNP-TV-Z]{8}$/`, pinned equal to `pairCode` by a test); `linkCodeProblem` gives `required`/`length`/`invalid`;
    - waiting polls `linkProgress` every `PAIR_POLL_MS`, one at a time, stopped while hidden and asked at once when shown; `data-progress` `waiting`/`received`/`trouble`;
    - notices (`AddTvNotice`): `unknown`, `new-code` (`used` and `ended`), `rate`, `failed`, `full`, `elsewhere`, `join-failed` (`join_failed`, `unknown_code`); focus on the field, or on "Send" for `rate`/`failed`;
    - `joined` → "TV added"; `added()` reloads Your TVs and runs `licence.checkNow()`.
  - **Main:** `DataEngine.licenceLink`/`licenceLinkProgress` (a licence worker per call, the polls too) and two host lines in main.tsx; 20 English strings in `en.ts` (Arabic in ar.js). The link screen gained the TV line (`licence.linkTv`, `data-testid="licence-link-tv"`).
  - **The pair stand-in** counts a sender's progress reads: `session.linkReads`.
  - **e2e:** `e2e/licence-add-tv.spec.ts` (stand-in, en and ar), `e2e/licence-add-tv-api.spec.ts` (`e2e:web`, front block `10.254.x.y`, listed in both Playwright configs), `e2e/new-tv.ts` (the test plays a new TV: `newTv(origin)`, `newTvReads(tv)`, `newTvSays(tv, status)`), text-fit's new views.
  - **Gates:** unit tests first (`add-tv.test.ts` 26); `apps/tv` 6,967 and engines/root/data/ui 12,460 in the foreground; lint, typecheck; e2e 2/2, the neighbouring licence specs 8/8, `e2e:web` 2/2 and 6/6, text-fit 4/4; mutation **112/112** (`artifacts/mutate73b2b2.py`: 105 unit, 7 e2e).
  - **Sizes:** **main.js 494.0 of 500 KB on Tizen (99%, +2.0)**, webOS 478.4; licence.js 31.7 (+6.4); ar.js 72.2; licence worker 116.4 (unchanged).
  - **Docs:** architecture.md "Built in step 73b2b2"; ADR-016 §B's line; RELAY 73b2b2's "Refined and built in leg 233"; progress row 233. No schema change, no migration, nothing in production. **The repo is PRIVATE.**

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (1, 2, 7); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 73** (grep `^- \[ \] 73\. `): 73b2b2's "Refined and built in leg 233", then **73c**; step 74 (grep `^- \[ \] 74\. `) to see what follows; the last progress rows (232, 233).
2. **The code 73c builds on:**
   - `e2e/licence-add-tv.spec.ts` and `e2e/new-tv.ts` (the sender, with the test as the new TV), `e2e/licence-link.spec.ts` (the new TV, with a scripted phone), `e2e/licence-seats.spec.ts` (join, Your TVs, removals), their `e2e:web` twins (`licence-add-tv-api`, `licence-link-api`, `licence-seats-api`);
   - `tools/engines/src/licence-stand-in.ts` (`next`, `household`, `join`, `households`, `seat()`; a seated TV's check counts its household's seats; how a removed TV's check answers: read it), `tools/engines/src/pair-stand-in.ts`, `e2e/config-server.ts`;
   - `e2e/onboard.ts` (`addXtreamAndWatch` with `?device=` for the real API), `e2e/remote-driver.ts`, `e2e/settings-rows.ts`, `e2e/no-plaintext.ts`;
   - the lock: `apps/tv/src/licence/licence-lock.ts`, `licence-schedule.ts`, `e2e/licence-lock.spec.ts`.
3. **Memory:** iptv-ui-test-gotchas (legs 228–233), iptv-pairing-test-gotchas (legs 230–233), iptv-e2e-tv-clock, iptv-own-keyboard-gotchas, iptv-text-fit-check; mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap, iptv-tv-bundle-polyfills.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean;
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, `cce1724` (73b2b2's tick, row 233), `8b7f401` (PR #269's merge = origin/main), `9e35efb`, `b7bae1e`;
   - `origin/relay/iptv-20261101-214120` = `9e35efb` (an ancestor), so the next push fast-forwards;
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 73c, "Two TVs in e2e"** (Standard done: refine first against the files above, write what changed into the step, tests first). RELAY's items: two browser contexts link; a sixth seat is refused; a removed TV locks at its next check; no plaintext crosses the server.
   - **Likely shape (to confirm in the refinement):** one Playwright test with two browser contexts (`browser.newContext()`; each its own IndexedDB, so its own TV key), both TV pages on the same config server (stand-in) and, for `e2e:web`, the same front with distinct `?device=` ids.
     - TV A makes a code; TV B opens Settings › Licence › "I have a Lablo code" (or the lock card's "I already have a licence"); A types B's code in Your TVs › "Add a TV"; B joins (`joined`), A shows "TV added" and two TVs.
     - A sixth seat: a household with five TVs (seeded with `config.licence.seat()`, or the real API's own refusal in `e2e:web`); B's join answers `full` and A shows `licence.addTvFull`.
     - A removed TV: A removes B in Your TVs; B's next check (`window.__LABLO_TEST__.checkLicence()`) under the locking rule shows the lock card. Read how the stand-in answers a check from a TV with no seat before writing the test.
     - No plaintext: every licence request, pairing payload and (in `e2e:web`) row holds no code, key, label key or label.
   - It is e2e only (no new product code expected); mutation may be short or N/A: say which in the step if there is no new logic.
   - **New `e2e:web` specs:** list them in both Playwright configs, take a new front block (10.251–10.254 are used: use `10.250.x.y`).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - secrets scan of `8b7f401..HEAD`; make the repo public; wait ~30 s; push; `gh pr create`; wait ~25 s;
   - wait with leg 14's Monitor command (bg-watcher-memory-reap; never `<(`);
   - green: `gh pr merge N --merge`, then private at once;
   - red: private first, read the log (`##[error]` too); a known flake gets `gh run rerun <id> --failed` (public again);
   - then `git fetch`, `git merge --ff-only origin/main`, tick 73c and 73, add a progress row, commit.
5. **Then step 74a** (purchase flow) if the leg is still light (unlikely). **main.js is at 494.0 of 500 KB:** 74a's main-side words need the lever first (the pairing screen, 10.7 KB, to a lazy file, or licence.js's English words in a lazy catalog). Plan that split in 74a's refinement.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. Commits, newest first: this handover's, `cce1724`, `8b7f401` (= origin/main), `9e35efb`, `b7bae1e`, `6a3067c`. The two after `8b7f401` are unpushed.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds e2e rows.
- **The relay run:** session 233 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (rebuilt this leg with the `/v1/link` routes), `apps/web/src/generated/prisma`, `dist/` (this leg's `build:tv`), `.cache/*`;
  - in `artifacts/`: `mutate73b2b2.py` and its `-unit`/`-e2e` logs, `e2e73b2b2-*.log`, `e2eweb73b2b2*.log`, `textfit73b2b2.log`, `unit73b2b2-*.log`, `lint73b2b2.log`, `typecheck73b2b2.log`, `buildweb73b2b2.log`, the partial `test73b2b2.log` (reaped), screenshots `licence-add-tv-*.png`; earlier legs' files.
- **Docker:** `lablo-web-postgres-1` is up.

## Verified vs not
- **Verified:**
  - 73b2b2, by CI 9/9 (PR #269), mutation 112/112 and the local gates above;
  - 73b2b1, by CI 9/9 (PR #268) and mutation 79/79; 73b2a, by CI 9/9 (PR #267) and mutation 115/115.
- **Not verified:**
  - two real TV pages linking each other in one test (73c);
  - "Add a TV" on a real TV (the own keyboard there, a licence worker per poll on a 2020 Samsung), and the link from a real phone;
  - 73b1's list, 73a's household and PIN pad, 72d's clock-jump watch on a real TV; the voucher from the TV (74a);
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
- **Pinned lists the full suite finds:** a new licence.js screen joins `apps/tv/src/lazy/licence-file.test.ts`'s `screens`; a new `StandInSession` field reaches the hand-made session in `tools/engines/src/pairing.test.ts`. Run `pnpm typecheck` after the LAST source change of the leg.
- **A new button before "Close"** moves every `…/actions/N` an e2e presses: grep `e2e/` for the screen's `actions/` paths and button-list assertions. (Your TVs' "Add a TV" left existing specs green: they assert focus paths or a typed code's list.)
- **The background full `pnpm test` was reaped for memory.** Its partial log already held a real failure: grep a reaped log for `FAIL` before leaving the rest to CI. In the foreground: `vitest run apps/tv --maxWorkers=3`, then `vitest run tools/engines test packages/data packages/ui --maxWorkers=3` (each under 10 minutes).
- **`e2e:web` CORS proof:** `front.forwarded` keeps only method, path and status; the TV page reading the answers is the proof, plus the request's `origin` header and one Node `fetch` with an `origin` header.
- **`apps/web/.next` was older than 73b2b1's routes** (no `link` folder): check `apps/web/.next/server/app/v1/` before an `e2e:web` run and `pnpm build:web` when a route is missing.
- **Fast e2e mutant kills (8 s)** were real: a control run (23.6 s pass) and one hand-made mutant failed at Your TVs' button list.
- **Heredocs:** a Python heredoc with `'` and `"` inside failed to parse once; patch scripts go through the Write tool, then `python -X utf8 <file>`.

**Leg 232 (73b2b1), still true:**
- **A route-dependent WHERE in `$queryRaw`** (no `Prisma.sql` in the repo): one boolean parameter, `AND (${!link}::boolean OR "purpose" = 'link')`. When an UPDATE gains a filter, the read that explains its refusal (404 vs 409) needs the same filter.
- **An eslint mutant's log line has no tail:** apply it once by hand to see the rule fire.
- **The licence worker's GETs** go with no headers (simple requests); its POSTs are preflighted (`content-type`).
- **Background mutation runs edit sources in place:** run nothing else on the worktree's code until `DONE`, then check `git status`.

**Leg 231 (73b2a) and earlier, still true:**
- **Phone page mutants:** `pnpm build:web && playwright … --project=phone` as `['cmd', '/d', '/s', '/c', '<one command>']` with a one-word `-g`; `pnpm build:web` after the run.
- **A zone-count mutant survives** when every view a test reaches has the zone's pushed count: test a view with another count.
- **The app hidden in e2e:** `setHidden(page, …)` (in `licence-link.spec.ts` and `licence-add-tv.spec.ts`); the pair stand-in's `session.polls` (the new TV's polls) and `session.linkReads` (a sender's reads).
- **Link screen facts:** a join that works pops only its own screen; a pair status answered 200 ends the worker's session; "Show a new code" after a failed join reuses the worker.
- **The e2e walks take the link screen first:** the page's third button (no seat) and the lock card's second open `licence-link`; for 73b1's typed-code screen: `remote.go('OK', 'licence-link/actions/0')`, then `remote.go('OK', 'licence-join/field/0')`.
- **The scripted phone:** `phoneLinks(origin, code, lablo)` (`tools/engines/src/pair-phone.ts`); the phone page's fixture (`apps/web/e2e/support.ts`) has `receiveLink()` and `tv('link')`.
- **The server's pairing row** is found by `codeHash` = b64url(sha256(code)).
- **`e2e:web` specs** are listed in both Playwright configs; `apps/web/.next` must be rebuilt (`pnpm build:web`) after server or phone-page changes.
- **The Licence page's buttons:** Close is `licence/actions/3` with no seat; `actions/3` with a seat and a code; `actions/2` with a seat and no code. A failed create keeps its code: its retry is "Add this TV". Your TVs' "Add a TV" is `licence-tvs/actions/0` on the kept code's list.
- **`front.forwarded`/`received` include the CORS preflight (OPTIONS):** filter by method.
- **The e2e config server is the worker's:** slice requests from the test's start; `households.clear()` where a test seeds them.
- **ListRow** is fixed-height: `height: auto` where it holds two lines; run `verify:engines --self-test` after row CSS changes.
- **Licence types and records:** `LicenceResult` and `LicenceView` carry `household`; the household record is `kv` `licence.household`: `{code, key}` or a restore's `{code}`.
- **Clocks:** `page.clock` moves main only (`installTvClock` for workers). Never judge a text-fit run or a mutant at XX:59.
- **Signals:** write two signals a computed reads in one `batch`; defer a navigator listener's push or pop by a microtask.
- **Specs that run only under `pnpm e2e:web`:** `backup-api`, `licence-voucher-api`, `licence-household-api`, `licence-seats-api`, `licence-link-api`, `licence-add-tv-api`.
- **Tests:** pin timeouts, caps, intervals and storage keys by value; canonical `bytes32`/`bytes16` test ids; a mutant must change what a test can see.
- **Escapes and text:** Write, Edit and Bash decode backslash-u escapes; Arabic TV catalog strings hold no Latin letters; no team, league or broadcaster names; run vitest from the repo root.
- **Main-safe code at Chromium 68:** none of `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`; no CSS `min()`/`max()` in main.js; probe new TV files for core-js injections (the per-file probe: memory iptv-tv-bundle-polyfills).

**CI and GitHub:**
- **Visibility:** PRIVATE except during CI. Public before a push to an open PR, a rerun or a PR create, then wait ~30 s. Private right after, then wait ~20 s before the next git call.
- **CI takes about 19 minutes** (PR #269: about 20).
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
- **Leg 233's small calls** (reversible until step 34; RELAY 73b2b2's "Refined and built in leg 233"):
  - the sender's own words (not the link screen's, whose "this TV" is the new TV); `used` and `ended` share one line;
  - the focus after a failure: the field, or "Send" for `rate` and couldn't-send;
  - "TV added" with "Done" (not a pop); the poll stops while hidden;
  - "Add a TV" shows after "Try again" and while loading too;
  - a licence worker per poll (main stays two lines).
- **Earlier legs' calls** stand as written in RELAY (leg 231's `/v1/link` routes and the PIN for "Add a TV"; leg 232's preflight headers, `failed` progress, `@lablo/protocol/pairing`).
- **For Omar (not blocking):**
  - **The never-online TV:** 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
  - **Prayer alerts under the lock:** 1. they wait like the other alerts (today); 2. they keep coming.
  - **Should Your TVs ask the parental PIN?** 1. no (today: the list and removal need none; "Add a TV" asks it); 2. yes, when a PIN is set.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g; step 73 is open for 73c.
- **main.js at 99% (494.0 KB):** the lever (the pairing screen to a lazy file, or licence.js's English words in a lazy catalog) comes before any more main-side words.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding: to Samsung's, "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?"; to the LG ticket, the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec.**
2. **73b2b2, press these keys:** `pnpm exec playwright test e2e/licence-add-tv.spec.ts --headed --workers=1`. It shows:
   - Settings › Licence: this TV joins a household by typing its code;
   - Your TVs with "Add a TV" before "Close"; the "Add a TV" screen (the steps, the code field, "Send");
   - a code no TV shows ("No TV shows this code…"); the new TV's code typed in lower case with a dash: "Waiting for the new TV…", the app hidden and shown, "The new TV has it…", then "TV added" and three TVs;
   - the same code again ("This code can't be used anymore…"); a new TV on a full code ("Your Lablo code has 5 TVs already…").
   - **Native read (Arabic):** the 20 strings after `licence.linkType` in `apps/tv/src/i18n/ar.ts` (`licence.linkTv` … `licence.addTvJoinFailed`).
3. **73b2a:** `e2e/licence-link.spec.ts --headed`; native read of the TV's five `licence.*` strings after `licence.removeFailed` and the phone's `link.*`, `field.lablo*`, `progress.receivedLink`, `done.joined…done.join_failed` (`apps/web/src/phone/catalog.ts`).
4. **73b1:** `e2e/licence-seats.spec.ts --headed`. **73a:** `e2e/licence-household.spec.ts`; **72d:** `e2e/licence-time.spec.ts`; **72c:** `e2e/licence-lock.spec.ts` (all `--headed --workers=1`).
5. **Decisions:** the never-online TV (1 or 2); Jerusalem (1, 2 or 3); prayer alerts under the lock (1 or 2); the PIN for Your TVs (1 or 2).
6. **Earlier legs' lists:** 72b's keys (the chip, the row, the page); 72a, 71d, 71c2 and 71c1's docs; 69h's keys; native reads of earlier Arabic strings; the LG notes (`docs/spikes/results.md`, leg 219).
7. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); on both TVs: the licence worker, the chip, licence.js's pages, the lock card, the link screen (a real phone scanning the QR), "Add a TV" between the two TVs; a typed Lablo code's scrypt time on each TV.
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
- **Eighty-eight CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidates 80–87** (legs 225–232): as in `git show bc8df27:HANDOVER.md` (grep "Candidate").
  - **Candidate 88 (leg 233):** after the last source change of a leg, run the full typecheck and every test file that pins a list the change extends (a lazy file's screens, a stand-in's record shape), and when a background full run is cut short, read its partial log for failures before leaving the rest to CI.
