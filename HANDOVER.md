# Lablo IPTV: relay leg 222 opening prompt (written by leg 221, 2026-11-30)

You are leg 222 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–220** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71a, 71b, and researched 71c. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 615 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 221 (this one):**
  - **71c refined and split** (RELAY 71c's "Split in leg 221" and "Refined in leg 221"): **71c1** the purchase (done), **71c2** Paymentwall's pingback (next).
  - **Two Samsung quotes checked by curl:** the list's `CheckValue` order (`AppID + CustomID + CountryCode + ItemType + PageNumber`) and that verify and apply take none. The research doc records both.
  - **The calls made in the refinement** (reversible until step 34; written into ADR-016 §F and §G "Built in step 71c1"):
    - the purchase request carries the TV's own `country`;
    - `CustomID` is the household id;
    - the product ids are constants, the same at both stores: `LABLO_PASS_1Y` and `LABLO_LIFETIME`;
    - **passes stack**, worked out at each check: a second pass adds a year to the latest end, and a refunded pass takes its year back;
    - Samsung's env (`SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`) is read on the first Samsung purchase.
  - **Step 71c1 is done** (PR #258, merged as `406da65`; RELAY 71c1's "Built in leg 221"; architecture.md "Built in step 71c1"):
    - **The route:** `POST /v1/licence/purchase` (`purchaseLicence` in `apps/web/src/server/licence.ts`). The household the request proves gets the licence, kept with the receipt's hash.
    - **The two stores:** the `fake` store works outside Vercel only. For Samsung, the invoice is listed for the household, verified, written, then applied.
    - **The DPI client:** `apps/web/src/server/stores/samsung-dpi.ts`, at Samsung's two hosts by zone. It is the one new file the outbound lint lets call `fetch`. `stores/products.ts` holds `STORE_PRODUCT_IDS`, `productOfStoreId` and `storeRefHash`.
    - **The stack:** `countingLicence` stacks passes (rows carry `createdAt`).
    - **The protocol:** `purchaseRequestSchema` gains `country`.
    - **Checks:**
      - tests first; full `pnpm test` 11,718 passed and `pnpm test:web` 223;
      - e2e licence and backup 4/4; mutation 99/99;
      - CI 9/9 on the first run.
  - **No schema, migration, TV code or production change. The repo is PRIVATE.**
- **Next: step 71c2** (Paymentwall's pingback), built from RELAY 71c2's line and the research doc's Part 2.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11, with its "No TV checks for now" line;
   - **step 71:** grep `^- \[ \] 71\. `, then 71c's "Researched in leg 220", "Split in leg 221", "Refined in leg 221", **71c1's "Built in leg 221"** and **the 71c2 line**, then 71d;
   - step 34's "More env vars" bullet (the Samsung names; Paymentwall's two come with 71c2);
   - the last progress rows (legs 220 and 221).
2. **`docs/research/04-store-server-apis.md`** Part 2 (Paymentwall):
   - §1 the pingback's parameters, types, `OK` answer and retries;
   - §2 the v3 signature: every parameter but `sig`, sorted, `name=value` joined with nothing between, the secret appended, SHA-256, lowercase hex; empty values kept;
   - §3 the IP range `216.127.71.0/24`;
   - §6 test mode (`is_test`); §8 refunds (`type` 2, `reason`).
3. **`docs/adr/ADR-016-licence-trial-token-household.md`:** §F (the route table; "Built in step 71c1") and §G (Paymentwall's paragraph, "Built in step 71c1").
4. **The code for 71c2:**
   - `apps/web/src/server/licence.ts`: `purchaseLicence` (the `createMany skipDuplicates` then `findUnique({ where: { store_receiptHash } })` pattern), `countingLicence`, `LicenceDeps`, `licenceRoute`, `LICENCE_LIMITS`;
   - `apps/web/src/server/stores/products.ts`: `productOfStoreId` (Paymentwall's `goodsid` uses the same ids), `storeRefHash` (for `ref`);
   - `apps/web/src/server/stores/samsung-dpi.ts`: `samsungSetupFrom` and `samsungCheckout`, the pattern for a lazily read env;
   - `apps/web/src/server/http.ts`: `clientIp`, `apiError`, `json`;
   - the schema's `Licence` (`store`, `receiptHash` unique with `store`, `refundedAt`; CHECKs: one owner, `until` null exactly for lifetime).
5. **Tests to copy the shape of:**
   - `apps/web/test/licence-purchase.web.test.ts`: `deps()` with `samsung`, `seatedHome()`, `row()`, `buy()` through `licenceRoute`, and the route test with `leaks`;
   - `apps/web/test/samsung-dpi.test.ts`: the env refusals and an independent vector from Python;
   - `apps/web/e2e/licence.spec.ts`'s third test;
   - `artifacts/mutate71c1.py` (base runner `artifacts/mutate63a.py`).
6. **Memory:** iptv-web-backend-gotchas (leg 221's block), mutation-script-windows (leg 221: parse the log with `ast`), use-write-tool-for-doc-batches, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap, write-tool-raw-unicode-escapes.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `8078a80` (RELAY tick 71c1), `406da65` (PR #258's merge), `64d2006`.
   - `origin/main` is `406da65`. `origin/relay/iptv-20261101-214120` is `64d2006`, an ancestor of `406da65`, so the next push is a fast-forward.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (Omar's option C). Don't run `ares-device`.
3. **Step 71c2: refine against the code first** (standard done; no UI). Write into RELAY 71c2 what changes. Points to settle:
   - **The route:** `GET /v1/licence/paymentwall` (a GET with a query; answer `OK` as `text/plain` with status 200; no TV CORS needed; `cache-control: no-store`).
   - **The order of checks:**
     1. the source range `216.127.71.0/24` on Vercel only, a second check;
     2. the signature (v3 only; set the project to version 3 in the runbook; compare in constant time);
     3. plain parameter names only (`^[A-Za-z0-9_]{1,64}$`, each once), so the sort can't differ from Paymentwall's PHP for nested names.
   - **`type` 0:** writes the licence to the household `uid` names (`uid` is the household id). Its fields:
     - `store` `paymentwall`;
     - `receiptHash` `storeRefHash(ref)`;
     - `kind` from `goodsid` via `productOfStoreId`;
     - `until` a year from now for a pass;
     - `createdAt` now.

     Use `createMany skipDuplicates`; a repeat `ref` answers `OK` and adds nothing.
   - **`type` 2:** marks the licence refunded. If type 0 never came, it writes the row already refunded (an upsert with `ON CONFLICT ("store", "receiptHash") DO UPDATE SET "refundedAt" = COALESCE(…)`), so a late type 0 adds nothing.
   - **Other types** (1, 12–14, 200–203, 220) answer `OK` and change nothing; log the type number only.
   - **A signed pingback for an unknown household or product:** 404 when live (Paymentwall resends every 30 minutes and its dashboard shows it); `OK` with nothing written when `is_test=1` (the review's test tool uses dummy users).
   - **Env:** `PAYMENTWALL_PROJECT_KEY` and `PAYMENTWALL_SECRET_KEY`, both or none, read lazily like Samsung's. Unset → the pingback answers 503 (Paymentwall resends). The project key is 75a's (the widget), but name and check both now. Add them to `.env.example`, the runbook's Vercel table and "Deploying" item list, and RELAY step 34's "More env vars".
   - **A rate limit?** Leg 221's lean was none: the signature comes before any database work. Decide and write it down.
   - **Test vectors:** compute v3 signatures in Python (hashlib) from a made-up secret. Never copy Paymentwall's SDK test secret (it was redacted from the research doc on purpose).
4. **Build** with tests first:
   - a pure signature module (`apps/web/src/server/stores/paymentwall.ts`; no `fetch`, so no lint change);
   - the route `src/app/v1/licence/paymentwall/route.ts`;
   - `apps/web/test/paymentwall.test.ts` (signature, env) and `licence-paymentwall.web.test.ts` (Postgres);
   - the no-plaintext search over `ref` and `uid`-adjacent values through the route file;
   - mutation with the list written first;
   - an API-only e2e in `apps/web/e2e/licence.spec.ts`. On the e2e server the env is unset, so expect 503. Or set a test secret in `playwright.web.config.ts`'s webServer env for a full pass: decide which.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap):
   - Secrets scan of `406da65..HEAD` (added lines; `git add -N` new files first).
   - Make the repo public, wait about 30 s, push, then `gh pr create`.
   - Wait about 25 s, check the checks are pending, then start ONE background watcher.
   - **On green:** `gh pr merge N --merge`, then make the repo private at once.
   - **On red:** make the repo private first, then read the log (`gh run view <run> --log-failed`). A known flake: rerun. A real failure: fix, commit, go public, push.
   - Then `git fetch` and `git merge --ff-only origin/main`. Tick the step, add the leg's row, commit. The 3 riskiest changes go in the final report.
6. **Then 71d** (the admin CLI: vouchers, refund, seat reset, lookup by voucher or receipt) if the leg is light; else hand over.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit, on `8078a80`, on `406da65` (= origin/main).
  - Both commits are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy, no production migration. The local dev database (Docker `lablo-web-postgres-1`, database `lablo`) is at `20261130124522_licence_tables` (no new migration this leg).
- **The relay run:** session 221 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 221's `pnpm build:web`, with the purchase route), `apps/web/src/generated/prisma`, `dist/` (leg 220's TV build; no TV code changed since), `.cache/*`;
  - `artifacts/`:
    - leg 221: `mutate71c1.py` (99 mutants), `mutate71c1-unit.log`, `test71c1.log`, `testweb71c1.log`, `lint71c1.log`, `typecheck71c1.log`, `buildweb71c1.log`, `e2eweb71c1.log`;
    - older: `mutate71b2.py`, `mutate63a.py` (the base runner), the LG tools.
- **Docker:** `lablo-web-postgres-1` is up. Nothing else runs (no `next start`, vitest or Playwright).

## Verified vs not
- **Verified (leg 221):**
  - **CI on PR #258:** 9/9 on the first run (engines 9m42s, media 14m38s). Merged as `406da65`.
  - **Locally:**
    - the full `pnpm test` (423 files, 11,718 passed, 14 skipped), `pnpm test:web` (223 passed, 28 in `licence-purchase.web.test.ts`), `pnpm lint`, `pnpm typecheck`, `pnpm build:web`;
    - e2e: `pnpm e2e:web` over `licence.spec.ts` and `backup.spec.ts`, 4/4;
    - mutation 99/99, each kill by a failing test (checked by parsing the log).
  - **The no-plaintext search** through the route file, with the real DPI client behind a scripted `fetch`: no receipt, TV id or secret, `auth` or DPI key in any row or log line.
  - **The two Samsung quotes**, by curl on the live page.
- **Not verified:**
  - **Samsung's real DPI:** nothing has called Samsung. The answer's field types (booleans as JSON or text, numeric ids) are taken both ways on purpose.
  - **Samsung's open questions:**
    - whether apply is idempotent;
    - the staging host (only Samsung's sample names it: ticket Q5);
    - CustomID as our id (ticket Q6);
    - whether the DPI portal lets us choose the item ids.
  - **Paymentwall:** everything (71c2), including the widget's required `email` (75a).
  - **Earlier legs' lists still stand:**
    - no admin CLI (71d);
    - the 503 and the `browser`/`fake` refusals never tried on Vercel;
    - 69h and the Samsung halves of 66g, 67e, 68g and 69g on a TV;
    - the LG's soaks;
    - the webOS `settings.query` group;
    - the prayer times against an authority's table;
    - Ramadan 1448's official dates;
    - the native reads.
- **Migrations and deploys:** none this leg.

## Gotchas and lessons (still true)
**This leg:**
- **A new `LicenceDeps` field must reach every test file's `deps()`** (`licence.web.test.ts`, `licence-household.web.test.ts`, `licence-purchase.web.test.ts`). Typecheck catches a missed one; vitest alone doesn't.
- **Run a handler as the route file does:** `licenceRoute('name', (d) => handler(d, req), () => deps)`. A throw answers 503 and logs `licence: <name> failed (<code or LicenceSetupError: message>)`; tests pin those lines.
- **A per-process client** (`samsungCheckout()` on `globalThis`): reset it in `beforeEach` and `afterEach`. `vi.stubGlobal('fetch', …)` must come before its first use, since it keeps the `fetch` it was made with.
- **Test helpers that let Postgres fill `createdAt`** get the wall clock: pin `createdAt: new Date(clock)` (the pass stack reads it).
- **The mutation log's lines are Python reprs.** Check each kill with `ast.literal_eval` plus a search for `Tests\s+(\d+) failed`; `sed` on `\x1b` misses them.
- **Writing the mutant list first** found a redundant check (removed) and two missing cases (added) before the run.
- **A heredoc'd Python patch** with backticks and quotes failed in bash itself. Write patch scripts with the Write tool; a one-line `python -c` works for small edits.
- **Wait commands:** `read -t N < /dev/zero` (foreground `sleep` is blocked).

**Leg 220, still true:**
- **A new settings screen id must join `SETTINGS_SCREENS`.**
- **`e2e/backup-api.spec.ts`'s restore runs only under `pnpm e2e:web`.**
- **Peer messages carry Omar's decisions:** write them into RELAY with his date and words.
- **Spot-check research quotes** with a small Python urllib script (tags stripped, quotes normalised).

**Legs 217–219, still true:**
- **The pg adapter sends a `Date` as UTC text:** write `${date}::timestamp(3)` in raw SQL.
- **`ORDER BY "id" COLLATE "C"`** for byte order.
- **An interactive `$transaction` with `FOR UPDATE`** works.
- **`uniqueViolation`** reads the adapter's wrapped 23505 shapes.
- **`createMany skipDuplicates`** is `INSERT … ON CONFLICT DO NOTHING`.
- **Prisma's drift check doesn't see a CHECK.**
- **`pass` is a forbidden column word;** a secret's column ends in `Hash`.

**Older, still true:**
- **Write, Edit and Bash text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **Arabic catalog strings have no Latin letters.**
- **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **Run vitest from the repo root.**
- **CI scope:** a `packages/protocol`, `packages/data` or `packages/core` change runs all 9 jobs; a web-only change runs 7.
- **Main-safe code at Chromium 68:** no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, or CSS `min()`/`max()`.
- **The mutation runner:** `check` mode first; edit no source until `DONE`; run no other tests meanwhile.
- **Web route tests:**
  - give each post its own `x-forwarded-for`;
  - pass dates as parameters;
  - run one file with `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`;
  - `wipe()` deletes `Licence`, `Seat`, `Household`, `Voucher`, `Trial` in that order.

**CI and GitHub:**
- The repo is PRIVATE except during CI. Flip it public before a push to an open PR, a rerun or a PR create. Wait about 30 s, flip it private right after, and wait about 20 s before the next git call.
- Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e.
- Before every pnpm or node tool command: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`.
- Python: `newline=""`, `python -X utf8`.
- No `jq` (use `gh --jq`).

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no TV binaries, certificates, tokens or addresses, no personal data. Env names only. Test secrets are made up; Paymentwall's SDK test secret is never copied in.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission and bucket setting needs his one-word OK. A local dev migration is test-only.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs:** none until the build-out steps are done (option C).

## Open decisions and gates
- **Jerusalem in the city list** (Omar's call; not blocking):
  1. leave it out (today);
  2. «القدس» under Palestine;
  3. under Israel.
- **Leg 221's calls (71c1; reversible until step 34; ADR-016 §F and §G "Built in step 71c1"):**
  - the country from the TV;
  - `CustomID` = the household id;
  - the constant product ids `LABLO_PASS_1Y` and `LABLO_LIFETIME`, the same at both stores;
  - passes stack at each check;
  - the purchase's licence is the household's and the answer is the calling TV's token (a TV not seated there sees it once it joins);
  - a failed apply answers 503 and keeps the row;
  - the DPI answer's own `CheckValue` isn't checked;
  - Samsung's env is read lazily, and `DEV` is refused on Vercel's production;
  - 20 purchases in 10 minutes per address.
- **For 71c2 to decide:** the rate limit (or none); the e2e's env; `is_test` handling.
- **Earlier calls:** leg 220's (69h); legs 218–219's (the licence platforms with `browser`, the voucher and seat rules, the token's life, the limits).
- **For 75a:** Paymentwall's required `email` against decision 7 (no email). It may need a line in the LG ticket.
- **For 72a:** what `licenceKey` comes from on a TV with a device ID.
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change 71c2 and 72–76. Consider adding to Samsung's: "May the seller choose the DPI item ids?"
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - step 69 stays open for 69g;
  - step 71 stays open for 71c2 and 71d (71c's parent line stays open until 71c2).
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages (Samsung);
  - the extras test's real timers;
  - text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste them from `docs/store/payments-questions.md`. Q5 and Q6 matter to 71c.
   - Consider adding to Samsung's: "May we choose the DPI item ids (we use LABLO_PASS_1Y and LABLO_LIFETIME)?"
   - Consider adding to the LG ticket: "Paymentwall's widget call requires the buyer's email; may our server leave it for the hosted form to ask?"
2. **71c1 (no UI):** skim ADR-016 §F and §G "Built in step 71c1".
   - **By hand:** `pnpm web:dev`, make a household (runbook web.md "The licence routes"), then post the purchase with `"country":"US","store":"fake","product":"pass","receipt":"fake-1"`. The token says `licensed`.
   - **A second receipt:** another pass's token ends a year later.
3. **69h, press these keys** (`pnpm dev`, a source added):
   - Settings › "Prayer times" (row 7): the page opens on "Choose your city", with "Prayer times: On" above it.
   - UP, OK: "Off", the page's one row. OK: On again.
   - Choose Makkah: "Ramadan countdown" and "Remove the city" end the page.
   - OK on "Remove the city": the question, "Cancel" focused. LEFT (RIGHT in Arabic), OK: four rows.
   - `?locale=ar-SA` for Arabic. Screenshots: `artifacts/screenshots/prayer-off-*.png`.
4. **Jerusalem:** answer 1, 2 or 3.
5. **Native read (Arabic):** 69h's 14 strings (`prayer.enabled*`, `prayer.countdown*`, `prayer.remove*` in `apps/tv/src/i18n/ar.ts`), 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, and the earlier lists.
6. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
7. **On the real TVs, after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG;
   - Audio Guidance (step 86).
8. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`.
9. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (tomorrow);
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec** (RELAY step 34's "Exactly what Omar creates" list):
    - **the Vercel names so far:** `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, and since 71c1 `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`;
    - 71c2 adds `PAYMENTWALL_PROJECT_KEY` and `PAYMENTWALL_SECRET_KEY`;
    - he puts the values in Vercel and a gitignored `.env` himself.
- **At the LG TV:** Dev Mode's "Remain Session" (extend it in the Developer Mode app).
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"); the refund policy; the DMCA agent;
  - the privacy text names funnel telemetry and the chosen city;
  - ADR-016's licence data, kept with no end date;
  - the speed test's 25 MB;
  - the adhan-js notice only if its data ships;
  - the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-four CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74 as listed in leg 219's handover (`git show a55c0c7:HANDOVER.md`).
  - Candidate 75 (leg 220): a new settings screen joins `SETTINGS_SCREENS`; a profile field's restore check runs under `pnpm e2e:web`.
  - Candidate 76 (leg 221): a new `LicenceDeps` field reaches every licence test's `deps()`; a store's env is read lazily so it can't stop the checks.
