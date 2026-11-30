# Lablo IPTV: relay leg 220 opening prompt (written by leg 219, 2026-11-30)

You are leg 220 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–218** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69f, 70, 71a, 71b1. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 590 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 219 (this one):**
  - **The LG answered** (16:09–17:00, the PC on 192.168.1.x; the Samsung not tried). Results in `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)", commit `3c0102d`:
    - **66g's HLS archive on the LG: pass** (Start over on an HLS-only account with the archive's `.ts` refused by a scenario, so the app took the `.m3u8`; RIGHT on the seek bar seeked a minute inside it). 66g's LG half is now complete; the Samsung half remains.
    - **69g's LG rest: pass** (a movie's pause and "Resume now"; the Pause and Mute cards in Arabic; BACK on a card plays the archive from the pause minute; the app hidden under a Mute card closes the card, gives the sound back, reopens live on show, no second alert). 69g's LG half is complete; the Samsung half remains.
    - The header's Hijri date and Home's "Coming up for you" pass on the LG.
    - **Seen once, cause unknown:** Lablo's page started again (`performance.navigation.type` 0) right after OK on the radio channel's row; not repeated. RELAY step 42 has a "Watch for (leg 219)" line.
  - **Step 71b2 is done** (PR #256, merged as `fac529f`; RELAY 71b2's "Refined in leg 219" and "Built in leg 219"; architecture.md "Built in step 71b2"; ADR-016 §F's "Built in step 71b2"; runbooks/web.md "The licence routes", renamed from "The licence check"). **Step 71b is ticked** (71b1 + 71b2).
    - **Routes** (`apps/web/src/server/licence.ts`): `POST /v1/licence/redeem` (`redeemLicence`, `useVoucher`: one CTE statement), `household` and `seat` (`createHousehold`/`joinHousehold` → `seatIn`, one interactive transaction under `SELECT … FOR UPDATE`), `seats` (`listSeats`), `seat/remove` (`removeSeat`); `voucherHash`, `voucherReceiptHash`, `uniqueViolation`, `LICENCE_PASS_MS` (365 days), limits `licence-redeem` 10/h, `licence-household` 30/10 min, `licence-seats` 60/10 min.
    - **`licence-setup.ts`:** `LicenceSetup.production` (`VERCEL` set) → `LicenceDeps.production`: the dev app's `browser` platform answers 400 on Vercel.
    - **Protocol:** `LICENCE_PLATFORMS` (`tizen`, `webos`, `browser`) and `appFields` (`platform`, `appVersion`) on check, redeem, household/seat and purchase. `PLATFORMS` stays the TVs' (telemetry, diagnostics).
    - **No schema change, no migration, no TV code.** Sizes unchanged (main.js 479.2 of 500 KB, settings.js 184.4 of 200).
  - **The repo is PRIVATE.**
- **Next: step 71c** (store verification). Refine it first; if its unknowns block it (the store tickets' answers are due 3 Dec), build **71d** (the admin CLI) first, which doesn't depend on the stores. First the TV checks below, only if a TV answers by itself.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 71** (grep `^- \[ \] 71\. `): 71b's "Refined in leg 218", 71b2's "Refined in leg 219" and "Built in leg 219", then **71c** and **71d**;
   - 72a (its "Found in leg 218" and "From 71b1"), 73a–73c, 74a–76 (the routes' callers, purchase);
   - 66g, 67e, 68g, 69g (`[needs TV]`: Samsung halves left), 42's "Watch for (leg 219)";
   - the last progress rows (legs 218 and 219).
2. **`docs/adr/ADR-016-licence-trial-token-household.md`:** §D (with "Built in step 71b1"), §F (table, "Built so far", "Built in step 71b2"), **§G (the store hosts the server may call)**.
3. **For 71c:** `docs/store/payments-questions.md` (the two tickets and any answers), `packages/protocol/src/licence.ts` (`purchaseRequestSchema`, `paymentStartRequestSchema`, `LICENCE_STORES`), `eslint.config.js`'s `NO_OUTBOUND_RULES` and `test/lint-web-outbound.test.ts` (71c must allow exactly the store hosts, only in `apps/web/src/server/stores/`), `apps/web/src/server/licence.ts` (`tokenFor`, `seatIn`'s licence move, `uniqueViolation`, `LICENCE_PASS_MS`), the schema's `Licence` (`store`, `receiptHash` unique with `store`, `refundedAt`).
4. **For 71d:** `apps/web/src/server/licence.ts`'s `voucherHash` (the CLI stores only the hash and prints the code once), `tools/sign-config` (a CLI's shape), the `Voucher` table and its CHECK.
5. **Tests to copy the shape of:** `apps/web/test/licence-household.web.test.ts` (`deps()` with `production`, `newTv()`, `newHome()`, `newCode()`, `voucher()`, `call()`, the failing-stub test, the route test with `leaks`), `licence.web.test.ts`, `apps/web/e2e/licence.spec.ts`; `artifacts/mutate71b2.py` (base runner `artifacts/mutate63a.py`).
6. **Memory:** iptv-web-backend-gotchas (leg 219's block), iptv-zod-protocol-gotchas, iptv-crypto-gotchas, iptv-legal-and-web-test-gotchas, iptv-relay-overlap-ci, bg-watcher-memory-reap, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-lg-tv-devmode (leg 219's block), iptv-samsung-tv, iptv-tv-autonomous-muted, iptv-mock-provider-gotchas.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, then `f340742` (RELAY tick 71b2 and 71b, leg 219's row), `fac529f` (PR #256's merge), `2a1acaa` (71b2), `3c0102d` (the LG results), `a74ef7c` (leg 218's handover).
   - `origin/main` is `fac529f`; `origin/relay/iptv-20261101-214120` is `2a1acaa` (an ancestor of `fac529f`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TVs, only if one answers by itself** (`tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`). The LG's halves of 66g, 68g and 69g are all done; nothing is owed on the LG except step 41/42's soaks (not this leg). Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv): then install today's main, mute Lablo after every launch, and run 66g's list on AVPlay, 67e's box, 68g and 69g (`__LABLO_TEST__.mute(true)` answers `'device'`; leave the TV's mute as found). Otherwise go on.
3. **Step 71c: refine against the code and the tickets** (standard done; no UI):
   - Samsung: `/invoice/verify` and `/invoice/apply` with the DPI key on the server (env name to choose; add it to `.env.example`, the runbook's Vercel table and RELAY step 34's list). The staging host is ticket Q5's open question; whether `customId` may be our own id is Q6.
   - Paymentwall: the pingback (`GET /v1/licence/paymentwall`), its signature checked; `payment` start answers the hosted form's URL signed on the server. The widget host, its parameters and the Payment Status API are unread (use the web-fetch agent; memory iptv-research-doc-method; quotes up to ~40 KB).
   - Both behind fakes in tests; the outbound lint allows exactly those hosts, in `apps/web/src/server/stores/` only (a narrow, tested exception; `test/lint-web-outbound.test.ts`).
   - `purchase` (store `samsung`, or `fake` outside production: refuse `fake` when `deps.production`) answers the token: a licence row with `store`, `receiptHash` (b64url SHA-256 of the store's reference), the household as owner; `(store, receiptHash)` unique, so a purchase counts once (reuse `uniqueViolation`). A pass extends: decide whether a second pass adds a year to the latest `until` (ADR-016's "passes bought again extend it") — write the call into ADR-016.
   - **If the unknowns block 71c** (no ticket answers yet, no readable Paymentwall docs): say so in RELAY 71c, then build 71d first (vouchers: beta lifetime and the reviewer's kind; refund: `refundedAt`; seat reset; lookup by voucher or receipt; `docs/runbooks/licence.md`), and come back to 71c.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap):
   - a secrets scan of `fac529f..HEAD` (added lines: password/secret/token/key values, emails, private IPs, 40+ character base64 runs; `git add -N` new files first). Test addresses: 192.0.2.x, 198.51.100.x, 203.0.113.x, 10.0.0.x;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks are pending, then ONE background watcher (`until gh pr checks N …; do read -t 45 < /dev/zero; done`);
   - **on green:** `gh pr merge N --merge` (or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a 500), then make the repo private at once;
   - **on red:** private first; read the job log; a known flake (memory iptv-ci-media-ffmpeg-apt) → public again, `gh run rerun <run> --failed`; a real failure → fix, commit, public, push;
   - wait about 20 s, `git fetch`, `git merge --ff-only origin/main` (or `git rebase origin/main` when local commits sit on the pushed head). This handover's commit is unpushed: it goes up with the next push. Tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `f340742` (RELAY tick), on `fac529f` (PR #256's merge), on `2a1acaa` (71b2), on `3c0102d` (LG results), on `a74ef7c`.
  - The remote branch is at `2a1acaa`; `origin/main` is at `fac529f`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no production migration. **The local dev database** (Docker `lablo-web-postgres-1`, database `lablo`) is at `20261130124522_licence_tables` (71b2 added no migration).
- **The relay run:** session 219 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (**leg 219's build, with the six licence routes**; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`), `apps/web/src/generated/prisma`;
  - `dist/`: **leg 219's `pnpm build:tv` of 71b2's tree** (TV code unchanged since `c4f3af4`, the build on the LG);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - leg 219: `mutate71b2.py` (121 mutants), `mutate71b2-unit.log` (run 1, 113/123) and `mutate71b2-unit-run2.log` (9/9); `testweb71b2.log`, `test71b2.log`, `lint71b2.log`, `typecheck71b2.log`, `buildweb71b2.log`, `buildtv71b2.log`, `e2eweb71b2.log`; `219-tools/` (`archive-ts-403.yaml`, `alert1-3.log`), `mock-219*.log`, `inspect-219.log`, `screenshots/lg219-*.png`;
    - leg 218: `mutate71b1.py`; leg 217: `mutate71a.py`, `217-tools/` (`rec.js`, `read.js`, `fixtures-hls/`);
    - older: `mutate63a.py` (the base runner), the LG tools (`lg-drive.ts`, `200-tools/`, `21L-tools/` with `mute.js`).
- **Docker:** `lablo-web-postgres-1` is up. No engine container running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo on the live list (muted, English, picture Fit), main `c4f3af4`'s build. Prayer times: city Doha, every prayer "Not moved", every alert Off, "Hijri date" Off. One past reminder (channel 1's 17:00 programme). Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 219):**
  - **On CI:** PR #256: 9/9 on the first run (engines 9m54s, media 15m2s, web 3m5s, unit 3m39s, lint 1m29s, e2e and throttled pass), merged as `fac529f`.
  - **Locally:** `pnpm test:web` (194 passed), full `pnpm test` (11,574 passed, 14 skipped), `pnpm lint`, `pnpm typecheck`, `pnpm build:web` (lists the six licence routes), `pnpm build:tv` (sizes unchanged), `apps/web/e2e/licence.spec.ts` (two tests) and `backup.spec.ts` against the build; mutation 121/121.
  - **The no-plaintext search** through the route files: no TV id or secret, Lablo code, household key or `auth`, label text (English, Arabic) or voucher code in any table's rows or the log, with controls.
  - **On the LG:** 66g's HLS archive, 69g's rest, the Hijri date, "Coming up for you" (above).
- **Not verified:**
  - **No route writes a purchase yet** (71c); no admin CLI (71d). The 503 and `browser` refusal on Vercel are tested with `VERCEL`/`production` locally, never on Vercel.
  - The page restart on the LG after OK on the radio row (seen once).
  - **Samsung's staging host** for the DPI calls (ticket Q5); whether `customId` may be our own id (Q6); whether `CancelStatus` shows a refund; **Paymentwall's** widget host, parameters, pingback signature and Payment Status API (unread).
  - **On the Samsung:** 66g, 67e, 68g, 69g, 68d2 through 69f2, the city picker. On the LG: the Ramadan countdown, My teams after 68d2, the 9 s buffering on live `.ts` (leg 217; not seen on HLS in leg 219).
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`).
  - The prayer times against an authority's table; Ramadan 1448's dates against the official Umm al-Qura calendar.
  - **A native read** of the Arabic strings on Omar's list (69f2's 20, 69f1's two, 69e1's 37, 69e2a's 14, 69e2b's six, 69c2's four, the GeoNames credit, leg 206's names).
  - Leg 205's list still stands (MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none this leg.

## Gotchas and lessons (still true)
**This leg:**
- **The pg driver adapter sends a `Date` parameter as UTC text with no zone** (`YYYY-MM-DD HH:MM:SS.mmm`). In raw SQL cast it, `${date}::timestamp(3)`: an untyped parameter inside a `CASE` or a `SELECT` list resolves as text and the insert fails; the cast also makes the stored time the UTC time whatever the session's zone.
- **`ORDER BY "id" COLLATE "C"`** for a byte order of base64url ids (the default collation orders them its own way, unlike JS `sort`).
- **Interactive `$transaction(async (tx) => …)` with `tx.$queryRaw … FOR UPDATE`** works with adapter-pg; return an outcome string from the callback and answer outside it. Do checks that refuse before any insert, so a refused call leaves nothing behind.
- **A unique clash in `$queryRaw`** reaches the code wrapped by the adapter; `uniqueViolation` reads `code`, `originalCode`, `kind: 'UniqueConstraintViolation'`, `meta.code`, `cause`, `meta.driverAdapterError` (the mutant on the top-level `code` survived until a unit test of each spelling; the live shape is one of the others).
- **Equivalent mutants:** a `NOT EXISTS` already held by a unique index, and a fast path that a fallback query repeats. Take them off the list with a note in the script's docstring.
- **The relay's context check fired at about 451k tokens** after a TV session plus a step: TV work costs context (screenshots, key output). Use `head -1` on `pnpm tv keys` output and `cut` on text reads.
- **On the LG, on live, UP and DOWN zap.** Show the bar with OK, never DOWN (leg 200's note "the first key only shows it (OK, DOWN)" holds only with an archive or a movie).
- **Hiding Lablo on the LG:** `ares-launch --device tv com.webos.app.home` (`com.palm.app.settings` and `com.webos.app.tvuserguide` open over Lablo without hiding it; `com.webos.app.photovideo` doesn't exist). `ares-launch --device tv com.lablo.iptv` shows it again on the same page.
- **A reminder card fires a minute before its programme and takes the next OK** ("Watch" opens the player): a reminder set for a check gets in the way of later key runs.
- **An HLS archive on the Xtream path:** the mock's `output_formats` refuse only live formats, and the app asks the archive `.ts` first; a scenario with `status 403` on `/timeshift/**/*.ts` (`artifacts/219-tools/archive-ts-403.yaml`) makes it take the `.m3u8`.
- **In Arabic, "Move the time" runs LEFT = later.**
- **`performance.timing.navigationStart`** tells a page restart from a running page (`performance.navigation.type` 0 = a fresh navigation).

**Leg 218, still true:**
- **The seat limit needs a row lock** (now built: `seatIn`). Test races with `Promise.all` of real calls, or a `deps.db` stub that does the competing write inside `$queryRaw`.
- **Prisma 7's one-statement tools:** `createMany({data: [row], skipDuplicates: true})` is `INSERT … ON CONFLICT DO NOTHING`; `updateManyAndReturn`; a conditional write through `$queryRaw … RETURNING`.
- **`apps/web/src/server/*.ts` imports `../../../../config/config.signed.json`:** vitest, the typecheck and `next build` bundle it.
- **The background CI watcher can be reaped for low memory;** a bounded foreground loop finishes the wait (in leg 219 it survived).
- **`LABLO_LICENCE_KEY`** is in `.env.example`, the runbook's Vercel table and RELAY step 34's list; 71c's DPI key and Paymentwall secret join them the same way.

**Leg 217, still true:**
- **Prisma's drift check doesn't see a CHECK constraint.** Only a test that has Postgres refuse a broken row holds it: raw `pg` errors carry `{code: '23514', constraint}` (a foreign key `23503`, a unique index `23505`).
- **A schema change:** edit `schema.prisma`, `prisma format`, `pnpm --filter @lablo/web exec prisma migrate dev --name <x> --create-only`, edit the SQL if needed, `prisma migrate deploy` (local dev: test-only), then `prisma generate`.
- **`pass` is a forbidden column word.** A column named for a secret must end in `Hash` (`plainSecretColumn`).
- **A heredoc with a Python patch fails on curly apostrophes** in test titles: use the Edit tool for test edits and the Write tool for scripts.
- **The LG answers by day and goes quiet:** do the TV work first, in one go; before stopping, end the mock and the inspector.
- **A prayer alert at a chosen minute, by keys:** a city whose prayer is within 30 minutes on the TV's clock, then "Move the time". To alert the same prayer again the same day, move its time to a future minute first, then take "Alert" through Off and back (Off resets "For" to 10 minutes).

**Older, still true:**
- **Write, Edit and the Bash command text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`. Raw Arabic characters are fine.
- **Arabic catalog strings have no Latin letters.** **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **Run vitest from the repo root.** A new `__LABLO_TEST__` member goes in `test-hook.ts`, `env.d.ts`, `e2e/lablo-test.d.ts`.
- **CI scope:** `apps/tv/src/player`, `apps/tv/src/prayer` or `packages/player` run engines and media; `packages/*/src` and `packages/crypto/test` run engines; `e2e/` runs every e2e job; `packages/data`/`packages/core` or `pnpm-lock.yaml` run all 9. A web-only change runs 7.
- **Main-safe code at Chromium 68:** avoid `JSON.stringify`, a `Uint8Array` value, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, CSS `min()`/`max()`. A constant from the protocol index pulls zod into a worker: use a schema-free subpath.
- **Mutation runner:** `check` mode first; never edit sources until `DONE`; don't run other tests while it runs (mutants change shared files).
- **Web route tests:** a route with a low rate limit answers 429 inside its own test (give each post its own `x-forwarded-for`); pass dates as parameters, never `now()`; read rows through Prisma; one web test file: `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`; web mutants that only an e2e catches need `pnpm build:web`; `wipe()` deletes `Licence`, `Seat`, `Household`, `Voucher`, `Trial` in that order.

**Driving the TVs:** keys and shots via `pnpm -s tv keys|shot|eval --webos` (eval a file with `@C:/path/file.js`), typing via `artifacts/lg-drive.ts type`; mute Lablo after every launch (`artifacts/21L-tools/mute.js`); `ares-inspect` drops after 25 min to 2 h; end `ares-inspect`, `pnpm mock`, `next start` by pid (ports 9998, 8080, 3100).

**CI and GitHub:** PRIVATE except during CI (public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call). CI runs on pull requests only. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back. No branch protection on main.

**The shell on this PC:** heavy work one at a time; `--workers=2` for e2e. **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Docker paths: `MSYS_NO_PATHCONV=1`. Python: `newline=""`, `python -X utf8`, patch scripts by the Write tool, `&&` between dependent commands. No `jq` (`gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: `read -t N < /dev/zero`. A foreground wait over 10 minutes moves to the background by itself.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`. `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only. No team, league or broadcaster names.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK. A migration on the local dev database is test-only: run it and record it.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e, 68g and 69g are `[needs TV]` (Samsung halves left).

## Open decisions and gates
- **Jerusalem in the city list (Omar's call; not blocking):** 1. leave it out (today); 2. «القدس» / "Jerusalem" under Palestine (East Jerusalem's coordinates); 3. under Israel (GeoNames' own row). A hand entry in `tools/cities/src/hand.ts` plus `pnpm cities` adds it either way.
- **Leg 219's calls (reversible until step 34; ADR-016 §F's "Built in step 71b2"):** licence platforms incl. `browser` (refused on Vercel); one voucher use per TV (receipt = hash of the code's hash and `tvIdHash`); a `pass` voucher gives a year; a voucher's licence goes to the TV's household if seated; create on an existing household with the right auth seats the TV; a TV seated elsewhere is refused (409), not moved; the list and removal need the household's auth and a known TV, not a seat; limits 10/h redeems, 30/10 min household writes, 60/10 min lists.
- **Leg 218's calls** (ADR-016 §D's "Built in step 71b1"): the state's order; today's rule (a TV whose trial began is `exempt` where the lock is off); a token holds 7 days; 120 checks/10 min and 100 new TVs/day per address; the signing key's refusals.
- **For 71c to decide:** whether a second pass extends the latest `until` by a year; the DPI key's and Paymentwall secret's env names.
- **For 72a to decide:** what `licenceKey` is derived from on a TV with a device ID (a typed backup code makes two TVs share a `tvId`).
- **Leg 217's calls** (ADR-016 §G): `lockFrom` written once; "last seen" on a seat only; a licence has one owner; store `voucher`; refunded is a date; no cascade; a `Trial` row kept for good.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though all their sub-steps are done; step 69 stays open for 69g; step 71 stays open for 71c–71d.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 71c and 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake; the LG's 9 s buffering on live `.ts` and its one page restart (watch in steps 41 and 42).

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste the Samsung and LG tickets from `docs/store/payments-questions.md` (Seller Office and Seller Lounge, 1:1 Q&A). Put each answer under its ticket's "Answers" section, or tell the relay. **71c needs Q5 and Q6.**
2. **Jerusalem (decision above):** answer 1, 2 or 3.
3. **71b1 + 71b2 (no UI):** skim ADR-016 §D's "Built in step 71b1" and §F's "Built in step 71b2" (each call reversible until step 34). By hand: `pnpm web:dev`, then the `curl` in runbooks/web.md "The licence routes" answers a token whose doc says `"state":"exempt"`.
4. **The LG (leg 219):** `docs/spikes/results.md`, "From the LG TV (2026-11-30, leg 219)"; screenshots `artifacts/screenshots/lg219-*.png` (the Arabic cards: `lg219-ar-pause-card.png`, `lg219-ar-mute-card.png`).
5. **71a (no UI):** skim ADR-016 §G's "Built in step 71a". To see the tables: `pnpm web:db`, then `pnpm test:web`.
6. **70a–70c (no UI):** skim ADR-016 §A, §B and §E. `pnpm sign-config verify` prints "No licence policy: the lock is off on every TV."
7. **69f2, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times": "Hijri date" (Off) and "Adjust the Hijri date" (Umm al-Qura). OK on "Hijri date": On. Back twice to the live list: today's Hijri date by the clock.
8. **69f1 back to 66c:** as in RELAY's "Built in" blocks and rows 184–214 (unchanged).
9. **Native read (Arabic):** 69f2's 20 strings, 69f1's «الإفطار بعد 2 س 14 د» and «الإمساك بعد 45 د» (is «الإمساك» right when it counts to Fajr, or «الفجر بعد …»?), the alert cards («حان وقت الصلاة: … متوقف مؤقتًا حتى …», «الصوت مكتوم حتى …»), and the earlier lists in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`, `hijri.*`, `ramadan.*`).
10. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
11. **On the real TVs:**
    - the Samsung halves of 66g, 67e, 68g, 69g (the TV's own mute, Voice Guide's rule); 68d2–69f2 and the city picker on the Samsung;
    - the LG's 2 h soak (watch for the page restart and the 9 s buffering);
    - on the Samsung: 39s7's inflow rule, step 21's zaps and soak, step 58's Larger text;
    - Audio Guidance (step 86).
12. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. **LG's ACG:** the app's manifest lists `settings.query` beside `deviceinfo.query`.
13. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (tomorrow);
  - the two store tickets by 3 Dec: **ready to paste in `docs/store/payments-questions.md`**;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names are `DATABASE_URL`, `R2_ACCOUNT_ID` (read at build too), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 token, Object Read & Write on the pairing bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET` (32+ characters) and `LABLO_LICENCE_KEY` (`pnpm sign-config keygen --out <file outside the repo>`: the file's line into Vercel, the printed public key into `config/config.json`'s `licence.tokenKeys`; kept in the password manager and on paper). Without it on Vercel the licence routes answer 503. Also a second, public R2 bucket on a custom domain for the speed file and the test stream. He puts the values in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them). **Step 34's first production migration includes the licence's five tables.**
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app. Lablo was left on the live list (muted, English).
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent, the store docs' placeholders;
  - the privacy text must name funnel telemetry, and the chosen city for prayer times (kept on the TV, sealed in the backup);
  - ADR-016 adds the licence's data: per TV, hashes of keys made on the TV, **kept with no end date** (a deleted row would restart the trial), the first check's platform and time; per household, sealed seat labels and each seat's last check; licence kind and dates; store receipt and voucher-use hashes. No email and no device ID. A TV that refused the device ID starts a new trial after a reinstall without its backup code, and the consent wording must say so;
  - the speed test downloads up to 25 MB per check;
  - About will need the adhan-js MIT notice only if its data ships (today test data only);
  - **GeoNames (CC BY 4.0) is credited** on About and in the terms (`GEONAMES_CREDIT`).
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-four CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
  - Candidate 72 (leg 203): no team, league or broadcaster names in code, tests or store copy; `test/rights-names.test.ts` enforces it.
  - Candidate 73 (leg 206): `pnpm cities` regenerates the city list by hand (never CI); a new lazy file's `import()` lives in main, its screens are painted through the component it gives, with a loading screen id of its own.
  - Candidate 74 (leg 217): a server column named for a secret ends in `Hash` (`plainSecretColumn`); a CHECK constraint is written by hand into its migration and needs its own test, since the drift check doesn't see it.
