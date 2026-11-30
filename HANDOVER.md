# Lablo IPTV: relay leg 224 opening prompt (written by leg 223, 2026-11-30)

You are leg 224 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–222** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71a–71c. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 630 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 223 (this one): step 71d refined, built and merged** (PR #260 as `99c2900`, 9/9 green on the first run). **Step 71 (the licence server) is ticked:** 71a–71d all done.
  - **The admin CLI `pnpm licence`** (`apps/web/admin/`):
    - `licence.ts` is the entry (tsx; `DATABASE_URL` from the env or `apps/web/.env`);
    - `licence-cli.ts` holds the arguments, the run and the printing;
    - `licence-admin.ts` holds the database work.
  - **The commands:**
    - `voucher --kind lifetime|pass|lock [--uses N] [--count M] [--yes]`;
    - `refund (--store samsung|paymentwall|fake --ref <ref> | --voucher <code> | --licence <number>) [--yes]` (`--voucher` closes the voucher and refunds all it gave);
    - `seat-remove (--code | --household <id>) (--seat <id> | --all) [--yes]`;
    - `lookup` by any of those five targets.
  - **How it behaves:**
    - The first line names the database, never its user or password, with `(not local)` for another host.
    - Writes are dry runs until `--yes`. A production write stays Omar's word each time.
    - A voucher's code is printed once, when it is made.
    - The Lablo code is asked for on a prompt, never typed on the command line. The CLI derives the household id and label key locally, so only the id reaches the database, and the seat labels open for support.
  - **The reviewer's `lock` voucher** (`licence.ts`: `VOUCHER_KINDS`, `LOCK_VOUCHER_BACK_MS`, `endTrial`):
    - It writes no licence. One statement counts a use and moves the TV's `lockFrom` 365 days back, so the trial is over wherever a rule locks.
    - Where no rule locks, the TV stays `exempt`, and a licence still wins.
    - Each redeem uses one use.
    - `useVoucher` now reads the kind first.
  - **Found and fixed:** Node's `parseArgs` refuses `--household -abc…`, and base64url ids start with `-` about one time in 32. `joinValues` now turns `--name value` into `--name=value`.
  - **Docs:**
    - `docs/runbooks/licence.md` (new): each command, and what support does for a refund, a lost code, a dead TV and a leaked voucher;
    - ADR-016 §B, §F ("Built in step 71d") and §G (the CLI deletes seats only);
    - architecture.md "Built in step 71d";
    - web.md (the voucher's by-hand INSERT replaced; `pnpm licence` in Commands);
    - RELAY 71d's "Refined/Built in leg 223".
  - **Checks:**
    - tests first: `licence-cli.test.ts` 23 and `licence-admin.web.test.ts` 25;
    - full `pnpm test` 11,765 passed; `pnpm test:web` 267;
    - lint, typecheck, `build:web`; e2e licence and backup 6/6;
    - mutation 107/108 (one equivalent), each kill by a failing test;
    - tested by hand against the dev database.
  - **No schema change** (only a comment), no migration, no protocol or TV code. **The repo is PRIVATE.**
- **Next: step 72a** (the TV's licence worker). Refine it first. It holds a decision for this leg: what `licenceKey` comes from on a TV with a device ID.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11, with its "No TV checks for now" line;
   - **step 72:** grep `^- \[ \] 72\. `. Read its "Refine first against" list, then **72a's lines**: the worker checks after the first paint and every 12 h, keeps the largest `serverNow`, works out the state with `graceDays` offline, and gives main.js only a small state signal; also the leg-218 `licenceKey` decision and the "From 71b1" notes;
   - 72b–72d, to keep 72a's interface right for them;
   - the last progress rows (legs 222 and 223).
2. **ADR-016** (`docs/adr/ADR-016-licence-trial-token-household.md`):
   - §A: the TV's keys, and "the master is kept only once the backup worker's `prepare` has run";
   - §C: the policy;
   - §D: the token, the state's order, "A token holds 7 days", "Still open, for step 72a";
   - §E: on the TV (the clock, before the first token, offline, telemetry);
   - §F: the routes (check, redeem).
3. **ADR-014** and the files 72 names:
   - `packages/data/src/config-schedule.ts` and `config-check.ts` (the worker's pattern for a scheduled signed fetch);
   - `apps/tv/src/gate/`;
   - `apps/tv/src/settings/settings-items.ts`;
   - `main.tsx` (the start order).
4. **The code 72a builds on:**
   - `packages/crypto/src/licence.ts`: `licenceKeys(master)`, `verifyLicenceToken`;
   - `packages/protocol/src/licence.ts`: the requests, `licenceTokenDocSchema`;
   - `packages/protocol/src/rules.ts`: `licenceRuleFor`, `trialEndsAt`;
   - the backup worker's `prepare` and master (`backup-service.ts`: "the typed code becomes this TV's own");
   - the TV's existing API clients (`packages/data`).
5. **Memory:**
   - iptv-tv-bundle-polyfills (main 480.4 of 500 KB: a worker has 150 KB);
   - iptv-data-layer-test-gotchas, iptv-crypto-gotchas, iptv-zod-protocol-gotchas (subpaths in workers);
   - iptv-store-build-test-copy, iptv-ui-test-gotchas, mutation-script-windows;
   - iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap, write-tool-raw-unicode-escapes, use-write-tool-for-doc-batches.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, `084595f` (RELAY tick 71d and 71), `99c2900` (PR #260's merge), `d64be2f`.
   - `origin/main` is `99c2900`. `origin/relay/iptv-20261101-214120` is `d64be2f`, an ancestor of `99c2900`, so the next push is a fast-forward.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (Omar's option C). Don't run `ares-device`.
3. **Step 72a: refine against the code first** (standard done). Write what changes into RELAY 72a. Points to settle:
   - **The `licenceKey` decision** (leg 218): a backup code typed on a second TV of the same brand becomes that TV's master, so two TVs share one `tvId`. The proposal in 72a: on a TV that has a device ID, always derive from the device ID's master, whatever the backup's source. Check what `backup-service.ts` keeps (the device ID's master, separate from the restored code?). Decide it and write it into ADR-016 §A. Before launch nothing is stored, so the call is reversible until step 34.
   - **Where the worker lives:** a new worker, or a module of an existing one, against the 150 KB per worker budget. Main.js (480.4 of 500 KB) gets only a small state signal.
   - **The clock (§E):** the largest `serverNow` seen, plus the running time counted since. A clock set back never extends a trial.
   - **Before the first token:** the trial counts from the TV's own first start. Offline, the token holds until `expiresAt` plus `graceDays`, then the TV is locked with a "couldn't check" reason.
   - **Storage:** the token cached in IndexedDB (webOS may wipe on update: architecture §1.3), a no-plaintext check for anything new that crosses the server.
   - **The platform field:** `browser` for the desktop dev app (refused on Vercel); the e2e needs the policy the server reads (72d adds it).
4. **Build** with tests first, then local checks: `pnpm test`, lint, typecheck, `build:tv` (sizes in the progress row), e2e for any UI, and the text-fit check for any new row.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap):
   - Secrets scan of `99c2900..HEAD` (added lines; `git add -N` new files first).
   - Make the repo public, wait about 30 s, push, then `gh pr create`.
   - Wait about 25 s, check the checks are pending, then start ONE background watcher.
   - **On green:** `gh pr merge N --merge`, then make the repo private at once.
   - **On red:** make the repo private first, then read the log. A known flake: rerun. A real failure: fix, commit, go public, push.
   - Then `git fetch` and `git merge --ff-only origin/main`. Tick 72a, add the leg's row, commit. The 3 riskiest changes go in the final report.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit, on `084595f`, on `99c2900` (= origin/main).
  - Both commits are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy, no production migration.
- **The local dev database** (Docker `lablo-web-postgres-1`, database `lablo`):
  - at `20261130124522_licence_tables` (no new migration);
  - it holds one closed `lock` voucher from leg 223's hand test (harmless).
- **The relay run:** session 223 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 223's `build:web`), `apps/web/src/generated/prisma`, `dist/` (leg 220's TV build; no TV code changed since), `.cache/*`;
  - `artifacts/`:
    - leg 223: `mutate71d.py` (108 mutants), `mutate71d-unit.log`, `test71d.log`, `testweb71d.log`, `lint71d.log`, `typecheck71d.log`, `buildweb71d.log`, `e2eweb71d.log`, `tsx-probe71d.ts`;
    - older: `mutate71c2.py`, `mutate63a.py` (the base runner), the LG tools.
- **Docker:** `lablo-web-postgres-1` is up. Nothing else runs.

## Verified vs not
- **Verified (leg 223):**
  - **CI on PR #260:** 9/9 on the first run. The root `package.json` change ran every job: engines chrome68 10m22s, media 15m21s. Merged as `99c2900`.
  - **Locally:**
    - the full `pnpm test` (425 files, 11,765 passed, 14 skipped);
    - `pnpm test:web` (267 passed; the admin file run 5 more times, 25/25 each);
    - `pnpm lint`, `pnpm typecheck`, `pnpm build:web`;
    - `pnpm e2e:web` over `licence.spec.ts` and `backup-api.spec.ts`, 6/6.
  - **Mutation:** 107/108 with one equivalent; the log was parsed with `ast` to confirm each kill came from a failing test.
  - **By hand against the dev database:**
    - the usage;
    - a voucher's dry run;
    - `--yes` (a `lock` code made, looked up, closed);
    - a bad argument (exit 2) and an unknown voucher (exit 1);
    - `--code` read from a pipe.
  - **The no-plaintext search** over the CLI's output and every table: neither voucher code (outside its creation), the Lablo code, its key, `auth` nor the receipt reference.
- **Not verified:**
  - **The CLI against a real production (Neon) database:** none exists before step 34.
  - **A `lock` voucher on a TV:** no TV code reads tokens yet (72a–72c), and the bundled config has no licence policy (step 72 adds one).
  - **Paymentwall's real pingbacks** (from 71c2):
    - that a type 2 carries its type 0's `ref`;
    - `uid` with `-` and `_`;
    - the widget's `email` (75a);
    - which receipt field holds `ref` (licence.md's lost-code case needs it).
  - **Samsung's open questions (71c1):**
    - whether apply is idempotent;
    - the staging host (ticket Q5);
    - CustomID as our id (ticket Q6);
    - the DPI's item ids and real answer types.
  - **Earlier legs' lists still stand:**
    - the 503s and the `browser`/`fake` refusals never tried on Vercel;
    - 69h and the Samsung halves of 66g, 67e, 68g and 69g on a TV;
    - the LG's soaks;
    - the webOS `settings.query` group;
    - the prayer times against an authority's table;
    - Ramadan 1448's official dates;
    - the native reads.
- **Migrations and deploys:** none this leg.

## Gotchas and lessons (still true)
**This leg (also in memory iptv-web-backend-gotchas, mutation-script-windows, gh-pr-checks-watch-race):**
- **Node's `parseArgs` (strict) refuses a string option's value starting with `-`.** Join `--name value` as `--name=value` first (`joinValues`). Random base64url ids hit it about one time in 32.
- **`bytes32` and `bytes16` are canonical:** the last character must come from `AEIMQUYcgkosw048` (32 bytes) or `AQgw` (16 bytes). A test id like `'D'.repeat(43)` is malformed.
- **`vitest -c vitest.web.config.ts <file>` runs only `*.web.test.ts`:** a unit file named there is skipped, so a mutant looks like it survived. Use `base.vitest([...])` for unit tests.
- **Pin a CLI's whole result** (`{status, lines, errors}`): a lines-only check let a stderr mutant through.
- **A root `package.json` change runs all 9 CI jobs** (about 15 minutes).
- **`useVoucher` reads the kind first:** a test that makes `$queryRaw` fail must create the voucher first.
- **No provider token prefix (`npg_`) in a made-up test password.**
- **tsx runs a CLI over the generated Prisma client:** test through an injected `connect` returning `{url, client, close}`.

**Legs 217–222, still true:**
- **`requiredEnv(env, NAMES, who)`** is the one way to read a store's env.
- **A route the TV doesn't call** passes `{}` as `licenceRoute`'s 4th argument.
- **`timingSafeEqual` throws on different byte lengths:** compare the Buffers' lengths.
- **A "no database read" claim** needs `deps.db()` after the cheap check.
- **The e2e server's env can hold made-up store keys** (`E2E_PAYMENTWALL_ENV`).
- **Boundary mutants can be equivalent.**
- **A new `LicenceDeps` field reaches all four licence test files' `deps()`.**
- **Run a handler as the route file does:** `licenceRoute('name', (d) => handler(d, req), () => deps)`.
- **Reset per-process setups on `globalThis`;** stub `fetch` before its first use.
- **Pin `createdAt: new Date(clock)`** in licence helpers.
- **Mutation log lines are Python reprs:** parse with `ast.literal_eval`.
- **The pg adapter sends a `Date` as UTC text:** write `${date}::timestamp(3)` in raw SQL.
- **`ORDER BY "id" COLLATE "C"`** for byte order.
- **Interactive `$transaction` with `FOR UPDATE`** works.
- **`uniqueViolation`** reads the adapter's wrapped 23505 shapes.
- **`createMany skipDuplicates`** is `ON CONFLICT DO NOTHING`.
- **Prisma's drift check doesn't see a CHECK.**
- **`pass` is a forbidden column word;** a secret's column ends in `Hash`.
- **A new settings screen id must join `SETTINGS_SCREENS`.**
- **`e2e/backup-api.spec.ts`'s restore runs only under `pnpm e2e:web`.**
- **Peer messages carry Omar's decisions:** write them into RELAY with his date and words.
- **Spot-check research quotes** with a small Python urllib script.

**Older, still true:**
- **Write, Edit and Bash text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **Patch scripts:** write them with the Write tool. A straight `'` inside a single-quoted TS test name breaks the file: use `’`.
- **Arabic catalog strings have no Latin letters.**
- **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **Run vitest from the repo root.**
- **CI scope:** a `packages/*` or root `package.json` change runs all 9 jobs; a web-only change runs 7.
- **Main-safe code at Chromium 68:** no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, or CSS `min()`/`max()` in main.js; probe new TV files for core-js injections.
- **The mutation runner:** `check` mode first; edit no source until `DONE`; run no other tests meanwhile.
- **Web route tests:** give each post its own `x-forwarded-for`; run one file with `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`; `wipe()` deletes `Licence`, `Seat`, `Household`, `Voucher`, `Trial` in that order.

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
- Wait with `read -t N < /dev/zero` (foreground `sleep` is blocked).

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:**
  - no secrets, no TV binaries, certificates, tokens or addresses, no personal data;
  - env names only;
  - test secrets are made up.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write needs his one-word OK. That includes `pnpm licence … --yes` against production. A local dev migration is test-only.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs:** none until the build-out steps are done (option C).

## Open decisions and gates
- **Jerusalem in the city list** (Omar's call; not blocking):
  1. leave it out (today);
  2. «القدس» under Palestine;
  3. under Israel.
- **Leg 223's calls (71d; reversible until step 34; ADR-016 §B and §F "Built in step 71d"):**
  - the reviewer's vouchers are a `lifetime` code (the full app) plus the new `lock` kind (shows the lock; the rule still decides; each redeem uses a use);
  - support names a household by its Lablo code, asked on a prompt and derived locally;
  - writes are dry runs until `--yes`;
  - `refund --voucher` closes the voucher;
  - the CLI deletes seats only (a household's erasure goes by hand, in licence.md's order).
- **For 72a (this leg decides):** what `licenceKey` comes from on a TV with a device ID.
- **Earlier calls:**
  - leg 222's (71c2: no rate limit on the pingback, one source range, version 3 only, plain names, test pingbacks give real licences, refunds by `ref`);
  - leg 221's (71c1);
  - leg 220's (69h);
  - legs 218–219's.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change 72–76.
- **Bookkeeping left as found:**
  - RELAY's parent lines 69c and 69e are unticked though their sub-steps are done;
  - step 69 stays open for 69g.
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
2. **71d (no UI):** skim `docs/runbooks/licence.md` and ADR-016 §F "Built in step 71d".
   - **By hand** (licence.md "By hand"):
     1. `pnpm web:dev`;
     2. `pnpm licence voucher --kind lifetime --yes`;
     3. redeem the printed code with the `curl` line: `licensed`;
     4. `pnpm licence lookup --voucher <code>`;
     5. `pnpm licence refund --voucher <code>`, then add `--yes`: the TV's check says `exempt`.
3. **71c2 (no UI):** ADR-016 §F and §G "Built in step 71c2". By hand: runbook web.md "Paymentwall's pingback", "By hand".
4. **71c1 (no UI):** ADR-016 §F and §G "Built in step 71c1". By hand: a fake-store purchase (runbook "The licence routes").
5. **69h, press these keys** (`pnpm dev`, a source added):
   - Settings › "Prayer times" (row 7): the page opens on "Choose your city", with "Prayer times: On" above it.
   - UP, OK: "Off", the page's one row. OK: On again.
   - Choose Makkah: "Ramadan countdown" and "Remove the city" end the page.
   - OK on "Remove the city": the question, "Cancel" focused. LEFT (RIGHT in Arabic), OK: four rows.
   - `?locale=ar-SA` for Arabic.
6. **Jerusalem:** answer 1, 2 or 3.
7. **Native read (Arabic):** 69h's 14 strings, 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, and the earlier lists.
8. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
9. **On the real TVs, after the build-out (option C):**
   - the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung;
   - the LG's 2 h soak; 69h on the LG;
   - Audio Guidance (step 86).
10. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`.
11. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (tomorrow);
  - the two store tickets by 3 Dec;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec** (RELAY step 34's "Exactly what Omar creates" list):
    - **the Vercel names:** `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`, `SAMSUNG_DPI_KEY`, `SAMSUNG_APP_ID`, `SAMSUNG_DPI_ZONE`, `PAYMENTWALL_PROJECT_KEY`, `PAYMENTWALL_SECRET_KEY`;
    - Paymentwall's project settings: the pingback URL `https://<domain>/v1/licence/paymentwall`, signature version 3, the product ids (runbook "Deploying" item 8);
    - he puts the values in Vercel and a gitignored `.env` himself.
- **At the LG TV:** Dev Mode's "Remain Session" (extend it in the Developer Mode app).
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"); the refund policy; the DMCA agent;
  - whether to offer a household's data deletion (licence.md's case 6: by hand today);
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
  - Candidate 78 (leg 223): `pnpm licence` is the licence's support tool; its `--yes` against production needs Omar's word each time; tests with random base64url ids must allow a leading `-`.
