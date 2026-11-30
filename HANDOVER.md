# Lablo IPTV: relay leg 223 opening prompt (written by leg 222, 2026-11-30)

You are leg 223 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–221** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71a, 71b, 71c1. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 625 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 222 (this one): step 71c2 refined, built and merged** (PR #259 as `4c086d8`; RELAY 71c2's "Refined in leg 222" and "Built in leg 222"; architecture.md "Built in step 71c2"; ADR-016 §F and §G "Built in step 71c2"). **71c is now ticked** (both halves done).
  - **The route:** `GET /v1/licence/paymentwall`, Paymentwall's pingback. It answers `OK` as `text/plain`, with no CORS header.
  - **The checks, before any database work, cheapest first:**
    1. the query: plain names, each once; at most 4096 characters; `uid`, `goodsid`, `type`, `ref`, `sig`; `sign_version` 3;
    2. the source `216.127.71.0/24`, on Vercel only (Vercel overwrites `x-forwarded-for`; quote checked by curl);
    3. the env;
    4. the version 3 signature, compared in constant time.
  - **What it writes:**
    - type 0: the household's licence, kept with `ref`'s hash;
    - type 2: refunded, in one upsert (written refunded if the purchase never came);
    - other types: `OK`, nothing written.
  - **Unknown household or product:** 404 live; `OK` in test mode (`is_test=1`). A test pingback for a real household gives a real licence.
  - **No rate limit:** an unsigned request costs no database or Upstash call.
  - **The files:**
    - `apps/web/src/server/stores/paymentwall.ts`: the query, the range, the signature and the env;
    - `licence.ts`: `paymentwallPingback`, `LicenceDeps.paymentwall`, and `licenceRoute`'s 4th argument `headers`;
    - `licence-setup.ts`: `requiredEnv` and `isSet`, now used by Samsung too;
    - the route `src/app/v1/licence/paymentwall/route.ts`.
  - **Env names** (in `.env.example`, the runbook's Vercel table, "Deploying" item 8 and step 34's list): `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`.
  - **Checks:**
    - tests first: `paymentwall.test.ts` (25) and `licence-paymentwall.web.test.ts` (19);
    - full `pnpm test`: 11,743 passed; `pnpm test:web`: 242;
    - e2e licence and backup 5/5 (a pingback through `next start` with made-up keys);
    - mutation 97/97, each kill by a failing test;
    - CI 7/7 on the first run (web-only).
  - **No schema, migration, protocol, TV code or production change. The repo is PRIVATE.**
- **Next: step 71d** (the admin CLI and `docs/runbooks/licence.md`). Step 71 closes with it.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11, with its "No TV checks for now" line;
   - **step 71:** grep `^- \[ \] 71\. `, then **71d's lines** (`pnpm licence`: vouchers for the beta's lifetime and the reviewer, refund, seat reset, lookup by voucher or receipt; `docs/runbooks/licence.md`; standard done), and 71c2's "Refined/Built in leg 222" for context;
   - the last progress rows (legs 221 and 222).
2. **ADR-016** (`docs/adr/ADR-016-licence-trial-token-household.md`):
   - §A–§B: vouchers, households and seats;
   - §F: the routes and their "Built in step 71b2/71c1/71c2" blocks;
   - §G's "Built in step 71a": "the admin CLI (step 71d) removes rows in order", "Refunded is a date";
   - "Consequences": a support path is a voucher, the admin CLI or a seat reset; Samsung's refunds go through a ticket and the CLI.
3. **The code 71d builds on:**
   - `apps/web/src/server/licence.ts`: `voucherHash`, `voucherReceiptHash`, `useVoucher`, `countingLicence`, `seatsOf`, `storeRefHash` (via `stores/products.ts`);
   - the schema's `Voucher` (`codeHash`, `kind`, `maxUses`, `uses`; CHECK `Voucher_uses_within_max`), `Licence` (`refundedAt`), `Seat`, `Household`, `Trial`;
   - the protocol's `voucherCode`: 12 Crockford base32 characters, no I, L, O or U.
4. **Existing CLIs to copy the shape of:**
   - `tools/sign-config/sign-config.ts`: `pnpm sign-config`, a tsx CLI with its own tests;
   - `apps/web/deploy/r2-config.ts`: `pnpm web:r2-config`, a web-side tsx CLI that writes files and prints commands, changing nothing itself.

   The new CLI needs the Prisma client (`apps/web/src/server/db.ts`'s `createDb(url)`), so `apps/web/deploy/` (or an `apps/web/admin/` folder) is the likely home. Root `package.json` gets `"licence": "tsx …"`. Check that tsx can load the generated Prisma client (memory: tsx couldn't load a file that imported CSS).
5. **Runbook** `docs/runbooks/web.md`:
   - "The licence's tables" and "The licence routes": the voucher's by-hand SQL insert is what 71d replaces;
   - "Deploying".
6. **Memory:**
   - iptv-web-backend-gotchas (legs 219–222's blocks);
   - mutation-script-windows (legs 221–222);
   - use-write-tool-for-doc-batches, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap, write-tool-raw-unicode-escapes.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `67b1fdc` (RELAY tick 71c2), `4c086d8` (PR #259's merge), `d3d4eda`.
   - `origin/main` is `4c086d8`. `origin/relay/iptv-20261101-214120` is `d3d4eda`, an ancestor of `4c086d8`, so the next push is a fast-forward.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (Omar's option C). Don't run `ares-device`.
3. **Step 71d: refine against the code first** (standard done; no UI). Write into RELAY 71d what changes. Points to settle:
   - **Where it runs and against which database:**
     - `DATABASE_URL` from the env or `apps/web/.env`, as `pnpm test:web` reads it;
     - it prints which host it talks to, without the password;
     - a production write is Omar's word each time (global rule), so it may need a `--yes` or a confirmation line, and a dry run by default.
   - **Vouchers:**
     - `pnpm licence voucher --kind lifetime --uses N` makes codes from 12 random Crockford characters;
     - it prints each code once and stores only `voucherHash`;
     - a reviewer's kind: what it gives (a pass? lifetime with one use?). Decide it and write it into ADR-016 §B.
   - **Refund:**
     - by receipt (store + the store's reference, hashed with `storeRefHash`) or by voucher;
     - it sets `refundedAt` (COALESCE: keep the first date);
     - the TV locks at its next check.
   - **Seat reset:** frees a household's seats (by household id), or one TV's seat. Decide what identifies a household to support, given the server holds only ids and hashes. The user reads the Lablo code on the TV: does the CLI take the code, or the household id? ADR-016 §A–§B say what the code is.
   - **Lookup:** by voucher code (its hash, uses, licences) or by receipt (store + ref → the licence and its household's seat count). Never print a stored hash's source; it isn't there.
   - **No-plaintext:** the CLI's own output and logs. Codes are printed once at creation only.
   - **Tests:** pure argument parsing plus Postgres tests (`*.web.test.ts`) through the CLI's functions; mutation with the list written first.
   - **`docs/runbooks/licence.md`:** each command, by-hand checks, and what support does for a refund, a lost code and a dead TV.
4. **Build** with tests first, then local checks: `pnpm test`, `pnpm test:web`, lint, typecheck, and `build:web` if web code changes.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap):
   - Secrets scan of `4c086d8..HEAD` (added lines; `git add -N` new files first).
   - Make the repo public, wait about 30 s, push, then `gh pr create`.
   - Wait about 25 s, check the checks are pending, then start ONE background watcher.
   - **On green:** `gh pr merge N --merge`, then make the repo private at once.
   - **On red:** make the repo private first, then read the log. A known flake: rerun. A real failure: fix, commit, go public, push.
   - Then `git fetch` and `git merge --ff-only origin/main`. Tick 71d and step 71, add the leg's row, commit. The 3 riskiest changes go in the final report.
6. **Then step 72a** (the TV's licence worker) is next in RELAY. Refine it first: it holds a leg-218 decision about `licenceKey` on a TV with a device ID.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit, on `67b1fdc`, on `4c086d8` (= origin/main).
  - Both commits are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy, no production migration. The local dev database (Docker `lablo-web-postgres-1`, database `lablo`) is at `20261130124522_licence_tables` (no new migration this leg).
- **The relay run:** session 222 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 222's `pnpm build:web`, with the pingback route), `apps/web/src/generated/prisma`, `dist/` (leg 220's TV build; no TV code changed since), `.cache/*`;
  - `artifacts/`:
    - leg 222: `mutate71c2.py` (97 mutants), `mutate71c2-unit.log`, `test71c2.log`, `testweb71c2.log`, `lint71c2.log`, `typecheck71c2.log`, `buildweb71c2.log`, `e2eweb71c2.log`;
    - older: `mutate71c1.py`, `mutate63a.py` (the base runner), the LG tools.
- **Docker:** `lablo-web-postgres-1` is up. Nothing else runs (no `next start`, vitest or Playwright).

## Verified vs not
- **Verified (leg 222):**
  - **CI on PR #259:** 7/7 on the first run (web-only; engines and media skipped). Merged as `4c086d8`.
  - **Locally:**
    - the full `pnpm test` (424 files, 11,743 passed, 14 skipped), `pnpm test:web` (242 passed), `pnpm lint`, `pnpm typecheck`, `pnpm build:web` (the route listed);
    - e2e: `pnpm e2e:web` over `licence.spec.ts` and `backup.spec.ts`, 5/5, after the final build;
    - mutation 97/97, each kill by a failing test (log parsed with `ast`).
  - **The no-plaintext search** through the route file with the process's setup: neither ref, key nor signature in any row or log line.
  - **Vercel's `x-forwarded-for` quote**, by curl on its request-headers page.
- **Not verified:**
  - **Paymentwall's real pingbacks:** nothing has called us. Unconfirmed:
    - that a type 2 carries its type 0's `ref` (step 75's first test refund checks it);
    - that the widget takes the household id as `uid`: the Smart TV page says "Alphanumeric", and the id has `-` and `_` (75a decides; it could send the id's 64 hex characters, and the pingback would then read both);
    - the widget's required `email` (75a).
  - **Samsung's open questions (from 71c1):**
    - whether apply is idempotent;
    - the staging host (ticket Q5);
    - CustomID as our id (ticket Q6);
    - whether the DPI portal lets us choose item ids;
    - the DPI's real answer types.
  - **Earlier legs' lists still stand:**
    - no admin CLI (71d);
    - the 503s and the `browser`/`fake` refusals never tried on Vercel;
    - 69h and the Samsung halves of 66g, 67e, 68g and 69g on a TV;
    - the LG's soaks;
    - the webOS `settings.query` group;
    - the prayer times against an authority's table;
    - Ramadan 1448's official dates;
    - the native reads.
- **Migrations and deploys:** none this leg.

## Gotchas and lessons (still true)
**This leg (also in memory iptv-web-backend-gotchas and mutation-script-windows):**
- **`requiredEnv(env, NAMES, who)`** in `licence-setup.ts` is the one way to read a store's env: it names the unset variables, never a value.
- **A route the TV doesn't call** passes `{}` as `licenceRoute`'s 4th argument (no CORS on its 503), and its refusals use `apiError(status, error)` with no headers.
- **`timingSafeEqual` throws on different byte lengths:** compare the Buffers' lengths, not the strings'.
- **A "no database read" claim is testable only if `deps.db()` comes after the cheap check:** pass `db: () => { throw … }`.
- **The e2e server's env can hold made-up store keys:** `E2E_PAYMENTWALL_ENV` in `apps/web/test/web-db.ts`, spread into `playwright.web.config.ts`.
- **Boundary mutants can be equivalent:** `>= MAX+1+1` is `> MAX+1`. Check each "off by one" mutant before the run.
- **A new `LicenceDeps` field reaches all four licence test files' `deps()`:** `licence.web.test.ts`, `licence-household.web.test.ts`, `licence-purchase.web.test.ts`, `licence-paymentwall.web.test.ts`.

**Leg 221, still true:**
- **Run a handler as the route file does:** `licenceRoute('name', (d) => handler(d, req), () => deps)`. A throw answers 503 and logs `licence: <name> failed (…)`; tests pin those lines.
- **A per-process client or setup on `globalThis`:** reset it in `beforeEach` and `afterEach`. `vi.stubGlobal('fetch', …)` must come before its first use.
- **Pin `createdAt: new Date(clock)`** in test helpers that write licences (the pass stack reads it).
- **The mutation log's lines are Python reprs:** check each kill with `ast.literal_eval` plus `Tests\s+(\d+) failed`.
- **Write patch scripts with the Write tool;** a one-line `python -c` works for small edits.
- **Wait commands:** `read -t N < /dev/zero` (foreground `sleep` is blocked).

**Legs 217–220, still true:**
- **The pg adapter sends a `Date` as UTC text:** write `${date}::timestamp(3)` in raw SQL.
- **`ORDER BY "id" COLLATE "C"`** for byte order.
- **An interactive `$transaction` with `FOR UPDATE`** works.
- **`uniqueViolation`** reads the adapter's wrapped 23505 shapes.
- **`createMany skipDuplicates`** is `INSERT … ON CONFLICT DO NOTHING`.
- **Prisma's drift check doesn't see a CHECK.**
- **`pass` is a forbidden column word;** a secret's column ends in `Hash`.
- **A new settings screen id must join `SETTINGS_SCREENS`.**
- **`e2e/backup-api.spec.ts`'s restore runs only under `pnpm e2e:web`.**
- **Peer messages carry Omar's decisions:** write them into RELAY with his date and words.
- **Spot-check research quotes** with a small Python urllib script (tags stripped, entities unescaped).

**Older, still true:**
- **Write, Edit and Bash text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **Arabic catalog strings have no Latin letters.**
- **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **Run vitest from the repo root.**
- **CI scope:** a `packages/protocol`, `packages/data` or `packages/core` change runs all 9 jobs; a web-only change runs 7 (about 13 minutes).
- **Main-safe code at Chromium 68:** no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, or CSS `min()`/`max()`.
- **The mutation runner:**
  - `check` mode first;
  - edit no source until `DONE`;
  - run no other tests meanwhile (docs edits are fine).
- **Web route tests:**
  - give each post its own `x-forwarded-for`;
  - pass dates as parameters;
  - run one file with `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`;
  - `wipe()` deletes `Licence`, `Seat`, `Household`, `Voucher`, `Trial` in that order.

**CI and GitHub:**
- **The repo is PRIVATE except during CI.**
  - Flip it public before a push to an open PR, a rerun or a PR create, then wait about 30 s.
  - Flip it private right after.
  - Wait about 20 s before the next git call.
- **Known flakes:**
  - `auto-next` ar-SA;
  - telemetry 30 s;
  - `epg-declared-300mb`;
  - `search-throttled`;
  - the `tv-data-engine-extras` setBusy race;
  - text-fit's resumed-player Back.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e.
- Before every pnpm or node tool command: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`.
- Python: `newline=""`, `python -X utf8`.
- No `jq` (use `gh --jq`).

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:**
  - no secrets, no TV binaries, certificates, tokens or addresses, no personal data;
  - env names only;
  - test secrets are made up; Paymentwall's SDK test secret is never copied in.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write (the admin CLI against production included) needs his one-word OK. A local dev migration is test-only.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs:** none until the build-out steps are done (option C).

## Open decisions and gates
- **Jerusalem in the city list** (Omar's call; not blocking):
  1. leave it out (today);
  2. «القدس» under Palestine;
  3. under Israel.
- **Leg 222's calls (71c2; reversible until step 34; ADR-016 §F and §G "Built in step 71c2"):**
  - no rate limit on the pingback;
  - only the docs' one source range: the SDKs' five older addresses are left out, and the runbook says what to do if the log shows `source` refusals;
  - version 3 signatures only;
  - plain parameter names only;
  - a test pingback for a real household gives a real licence;
  - a refund goes by `ref` alone and keeps the first refund's date;
  - type 1 (goodwill) changes nothing.
- **For 71d to decide:**
  - the reviewer voucher's kind;
  - what identifies a household to support (the Lablo code or its id);
  - the CLI's dry-run and confirmation for a production write.
- **Earlier calls:** leg 221's (71c1: the country from the TV, `CustomID` = household id, constant product ids, passes stack, 20 purchases in 10 minutes); leg 220's (69h); legs 218–219's (the licence platforms with `browser`, the voucher and seat rules, the token's life, the limits).
- **For 75a:**
  - Paymentwall's required `email` against decision 7 (no email);
  - `uid` "Alphanumeric": the household id as it is, or its 64 hex characters.
- **For 72a:** what `licenceKey` comes from on a TV with a device ID.
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change 72–76. Consider adding to Samsung's: "May the seller choose the DPI item ids?"
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - step 69 stays open for 69g;
  - step 71 stays open for 71d.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **Later fixes without a step:**
  - a reference check on the connection page (step 34);
  - AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping;
  - back-to-back outages (Samsung);
  - the extras test's real timers;
  - text-fit's XX:59 trap;
  - the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste them from `docs/store/payments-questions.md`.
   - Consider adding to Samsung's: "May we choose the DPI item ids (we use LABLO_PASS_1Y and LABLO_LIFETIME)?"
   - Consider adding to the LG ticket: "Paymentwall's widget call requires the buyer's email; may our server leave it for the hosted form to ask?" and "Does Paymentwall's `uid` accept `-` and `_`?"
2. **71c2 (no UI):** skim ADR-016 §F and §G "Built in step 71c2".
   - **By hand:** runbook web.md "The licence routes", "Paymentwall's pingback", "By hand":
     1. put made-up `PAYMENTWALL_*` values in `apps/web/.env`, run `pnpm web:dev` and make a household;
     2. sign a query with the printed `node -e` line and `curl` it: it answers `OK`;
     3. the TV's check says `licensed`;
     4. the same query with `type` `2` makes the TV `exempt` again.
3. **71c1 (no UI):** ADR-016 §F and §G "Built in step 71c1". By hand: a fake-store purchase (runbook "The licence routes").
4. **69h, press these keys** (`pnpm dev`, a source added):
   - Settings › "Prayer times" (row 7): the page opens on "Choose your city", with "Prayer times: On" above it.
   - UP, OK: "Off", the page's one row. OK: On again.
   - Choose Makkah: "Ramadan countdown" and "Remove the city" end the page.
   - OK on "Remove the city": the question, "Cancel" focused. LEFT (RIGHT in Arabic), OK: four rows.
   - `?locale=ar-SA` for Arabic. Screenshots: `artifacts/screenshots/prayer-off-*.png`.
5. **Jerusalem:** answer 1, 2 or 3.
6. **Native read (Arabic):** 69h's 14 strings (`prayer.enabled*`, `prayer.countdown*`, `prayer.remove*` in `apps/tv/src/i18n/ar.ts`), 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, and the earlier lists.
7. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
8. **On the real TVs, after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG;
   - Audio Guidance (step 86).
9. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`.
10. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (tomorrow);
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec** (RELAY step 34's "Exactly what Omar creates" list):
    - **the Vercel names:** `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, and since 71c2 `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - Paymentwall's project settings: the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3, the product ids (runbook "Deploying" item 8);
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
  - Candidate 77 (leg 222): a store's env goes through `requiredEnv`; a non-TV route passes `{}` to `licenceRoute` (no CORS).
