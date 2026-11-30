# Lablo IPTV: relay leg 221 opening prompt (written by leg 220, 2026-11-30)

You are leg 221 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–219** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69f, 70, 71a, 71b. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 600 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 220 (this one):**
  - **Two decisions from Omar** (2026-11-30, given in leg 219's tab after its handover and relayed by a peer message; written into RELAY as `ef1ab59`):
    1. **A new step 69h before 71c:** prayer features can be turned off ("1 and add button to disable feature").
    2. **Option C: no TV checks at all until the build-out steps are done.** Don't probe the TVs at a leg's start. It is written into RELAY's top TV paragraph and Standard done's `[needs TV]` line, and memory iptv-tv-autonomous-muted. The `[needs TV]` items (66g, 67e, 68g and 69g's Samsung halves, steps 41/42's TV work) wait in "Checks for Omar".
  - **Step 69h is done** (PR #257, merged as `7c705d5`; RELAY 69h's "Refined in leg 220" and "Built in leg 220"; architecture.md "Built in step 69h"):
    - **The profile's new optional field `prayerOff: true`** (`packages/data/src/prayer.ts`: `prayerOffOf`, `applyPrayerOff`; the edit `{ kind: 'prayerOff'; off }`). Off hides the prayer times, the alerts, the Hijri date and the Ramadan countdown, and keeps every setting.
    - **The countdown's switch:** `countdown: false` inside `prayer`.
    - **Main's store** (`prayer-store.ts`): `enabled`, `setEnabled`, and the gated signals `active` and `shownHijri`. The alert clock, the countdowns and the header's date read those.
    - **Settings › "Prayer times":** "Prayer times" On/Off is row 0. While on, the page opens on the city's row (`CITY_ROW` 1). With a city, "Ramadan countdown" and "Remove the city" end the page. "Remove the city" asks first (`prayer-remove`, "Cancel" focused).
    - The page has 15 rows with a city, 4 without, and 1 while off.
    - 14 strings (en, ar).
    - Mutation 59/59. Sizes: main.js 480.4 of 500 KB, settings.js 186.1 of 200, ar.js 63.5.
  - **71c researched** (`docs/research/04-store-server-apis.md`; RELAY 71c's "Researched in leg 220"). Two agents gathered verbatim quotes; I confirmed 17 of them by curl. **Nothing blocks 71c:**
    - Samsung's verify answers no product, so the server reads the keyed `invoice/list`.
    - The staging host is `sbox-checkoutapi.samsungcheckout.com` (from Samsung's sample).
    - Samsung's FAQ allows our own CustomID.
    - Paymentwall's pingback: v3 SHA-256 over every parameter except `sig`, sorted, then the secret; the answer is `OK`.
    - Paymentwall's widget call requires `email`, which conflicts with decision 7. That's a question for 75a, not 71c.
  - **No schema, server or production change. The repo is PRIVATE.**
- **Next: step 71c** (store verification), built from RELAY 71c's research block.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11 (with its new "No TV checks for now" line);
   - **step 71** (grep `^- \[ \] 71\. `): 71b's refined and built blocks, then **71c with "Researched in leg 220"**, then 71d;
   - 72a ("Found in leg 218", "From 71b1"), 73a–73c, 74a–76 (the routes' callers and purchase);
   - the last progress rows (legs 219 and 220).
2. **`docs/research/04-store-server-apis.md`:** Part 1 (Samsung: transport, list, CheckValue, staging, custom ID) and Part 2 (Paymentwall: pingback, signature, IPs, widget).
3. **`docs/adr/ADR-016-licence-trial-token-household.md`:** §D, §F (the route table, "Built in step 71b2"), **§G** (the store hosts), Consequences (refunds).
4. **The code for 71c:**
   - `packages/protocol/src/licence.ts`: `purchaseRequestSchema`, `paymentStartRequestSchema`, `LICENCE_STORES`, `storeRef`;
   - `apps/web/src/server/licence.ts`: `claimTv`, `tokenFor`, `seatIn`'s licence move, `useVoucher` (the one-statement pattern), `uniqueViolation`, `LICENCE_PASS_MS`, `licenceRoute`;
   - `licence-setup.ts` (`production`, the env reading);
   - `eslint.config.js`'s `NO_OUTBOUND_RULES` and `test/lint-web-outbound.test.ts` (allow exactly the two Samsung hosts, only in `apps/web/src/server/stores/`);
   - the schema's `Licence` (`store`, `receiptHash` unique with `store`, `refundedAt`).
5. **Tests to copy the shape of:**
   - `apps/web/test/licence-household.web.test.ts` (`deps()` with `production`, `newTv()`, `newHome()`, `call()`, the failing-stub test, the route test with `leaks`);
   - `apps/web/e2e/licence.spec.ts`;
   - `artifacts/mutate71b2.py` (base runner `artifacts/mutate63a.py`).
6. **Memory:** iptv-web-backend-gotchas, iptv-zod-protocol-gotchas, iptv-crypto-gotchas, iptv-legal-and-web-test-gotchas, iptv-research-doc-method, iptv-relay-overlap-ci, bg-watcher-memory-reap, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -6` shows this handover's commit, `5e1bf69` (RELAY tick 69h), `7c705d5` (PR #257's merge), `c97cefa`, `c3bd602`, `91443a3`.
   - `origin/main` is `7c705d5`. `origin/relay/iptv-20261101-214120` is `c97cefa`, an ancestor of `7c705d5`, so the next push is a fast-forward.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (Omar's option C). Don't run `ares-device`.
3. **Step 71c: refine against the code first** (standard done; no UI). Write into RELAY 71c what changes. Points to settle:
   - **The purchase request for Samsung.** The DPI calls need `CountryCode`, the TV's Samsung country. Decide whether the request carries a `country` (two letters) or the server uses the geo header. It needs `CustomID`: lean on the household id (43 characters, under Samsung's limit of 100). `receipt` is the `InvoiceID`.
   - **Which product ids map to pass and lifetime per store:** env, the signed config, or constants.
   - **Env names:** the DPI key, Samsung's app id, the zone (`prd`, or `sandbox` → `sbox-checkoutapi…`), Paymentwall's project key and secret. Add them to `.env.example`, runbooks/web.md's Vercel table and RELAY step 34's list.
   - **Whether a second pass adds a year to the latest `until`** (ADR-016: "passes bought again extend it"). Write the call into ADR-016.
   - **Spot-check by curl** the two quotes not yet checked: the list's `CheckValue` field order, and that verify/apply take none.
   - **If one leg can't hold it, split it:** 71c1 (the purchase route, Samsung's DPI client behind an interface with a fake, the `fake` store outside production, the lint exception), then 71c2 (`GET /v1/licence/paymentwall`: signature first, `type` 0 adds the licence to the household named by `uid` with `ref`'s hash and a repeat answers `OK` adding nothing, `type` 2 sets `refundedAt`, a bad signature is refused).
4. **Build** with tests first, the no-plaintext search over the new rows (receipt and `ref` only as hashes), mutation with the list written first, and an API-only e2e in `apps/web/e2e/licence.spec.ts`.
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap):
   - Secrets scan of `7c705d5..HEAD` (added lines; `git add -N` new files first).
   - Make the repo public, wait about 30 s, push, then `gh pr create`.
   - Wait about 20 s, check the checks are pending, then start ONE background watcher.
   - **On green:** `gh pr merge N --merge`, then make the repo private at once.
   - **On red:** make the repo private first, then read the log (`gh run view <run> --log-failed`). A known flake: rerun. A real failure: fix, commit, go public, push.
   - Then `git fetch` and `git merge --ff-only origin/main`. Tick the step, add the leg's row, commit. The 3 riskiest changes go in the final report.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit, on `5e1bf69`, on `7c705d5` (= origin/main).
  - This handover's commit and `5e1bf69` are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy, no production migration. The local dev database (Docker `lablo-web-postgres-1`, database `lablo`) is at `20261130124522_licence_tables`.
- **The relay run:** session 220 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 219's build; web code unchanged since), `apps/web/src/generated/prisma`, `dist/` (leg 220's `pnpm build:tv` of 69h), `.cache/*`;
  - `artifacts/`:
    - leg 220: `mutate69h.py` (59 mutants), `mutate69h-unit.log`, `mutate69h-e2e.log`, `test69h.log`, `lint69h.log`, `typecheck69h.log`, `buildtv69h.log`, `e2e69h-*.log`, `e2eweb69h.log`;
    - `screenshots/prayer-off-*.png` and `screenshots/text-fit/*-settings-prayer-{off,end,remove}.png`;
    - older: `mutate71b2.py`, `mutate63a.py` (the base runner), the LG tools.
- **Docker:** `lablo-web-postgres-1` is up. Nothing else runs (no mock, `next start`, vitest or Playwright).

## Verified vs not
- **Verified (leg 220):**
  - **CI on PR #257:** the first run had 8/9; `web` failed on a wrong assertion of mine in `backup-api.spec.ts`'s Arabic run. Fixed as `c97cefa`. The second run: 9/9 (engines 10m32s, media 14m8s). Merged as `7c705d5`.
  - **Locally:**
    - full `pnpm test` (422 files, 11,660 passed, 14 skipped), `pnpm lint`, `pnpm typecheck`, `pnpm build:tv`;
    - e2e: `prayer-off` 2/2; the prayer, Hijri, Ramadan and backup specs 9/9; the text-fit walk 4/4; `backup-api.spec.ts` under `playwright.web.config.ts` 2/2;
    - the root and tools/engines walk tests; mutation 59/59;
    - the shots looked at.
  - **71c's research:** 17 quotes confirmed by curl on the live pages.
- **Not verified:**
  - 69h on a real TV (option C).
  - The 14 new Arabic strings (Omar's native-read list).
  - Turning the switch On within an alert's length after its minute gives a late card ("late is now", the clock's rule). Reasoned, not tested.
  - **For 71c:** the list's `CheckValue` field order; Samsung's staging host (only in the sample: ticket Q5); CustomID as our id (ticket Q6); `CancelStatus` on a refund; Paymentwall's required `email` (75a).
  - **Earlier legs' lists still stand:**
    - no route writes a purchase yet; no admin CLI (71d);
    - the 503 and the `browser` refusal never tried on Vercel;
    - the Samsung's halves of 66g, 67e, 68g and 69g;
    - the LG's soaks;
    - the webOS `settings.query` group;
    - the prayer times against an authority's table;
    - Ramadan 1448's official dates;
    - the native reads.
- Migrations and deploys: none this leg.

## Gotchas and lessons (still true)
**This leg:**
- **A new settings screen id must join `SETTINGS_SCREENS`** (`apps/tv/src/settings/settings-state.ts`). settings.js draws only the screens listed there. Without it, the e2e sees the focus land (`prayer-remove/actions/1`) but nothing drawn. `guides-state.test.ts` pins the list.
- **`e2e/backup-api.spec.ts`'s restore runs only under `pnpm e2e:web`** (`playwright.web.config.ts`, with `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`), not under `--project=chromium`. Its Arabic run writes no places (`placesFor` is English only), so compare a restored field with `opened`'s, never with a literal. Run it locally after touching the profile's touch list.
- **The prayer page** has 15 rows with a city, 4 without, and the switch alone while off. It opens on the city's row (1) while on. e2e focus paths are `prayer-times/rows/N` with the city at 1, Isha at 10, the Hijri rows at 11–12, the countdown at 13 and the removal at 14.
- **`Screen.focus(zone, index)` past a zone's count clamps** to its last row. A mutant that only moves the focus past the end is equivalent.
- **Peer messages carry Omar's decisions** (memory relay-peer-session-decisions): write them into RELAY with his date and words. One came mid-leg and changed the leg's step.
- **Two research agents in parallel** took 6–8 minutes each. Save their reports into `docs/research/`, redacting SDK test secrets (a 32-hex test secret in Paymentwall's SDK tests). Spot-check by a small Python urllib script (tags stripped, quotes normalised).
- **The relay's context check fired at about 450k** while the second CI run waited. A UI step plus research fits one leg, but only just.

**Leg 219, still true:**
- **The pg driver adapter sends a `Date` as UTC text with no zone.** Cast it in raw SQL: `${date}::timestamp(3)`.
- **`ORDER BY "id" COLLATE "C"`** for byte order.
- **An interactive `$transaction` with `FOR UPDATE`** works: return an outcome string, and do the refusing checks before any insert.
- **`uniqueViolation`** reads the adapter's wrapped 23505 shapes (`code`, `originalCode`, `kind`, `meta`, `cause`).

**Leg 218, still true:**
- Test races with `Promise.all` of real calls, or a `deps.db` stub writing inside `$queryRaw`.
- `createMany skipDuplicates` is `INSERT … ON CONFLICT DO NOTHING`.
- `apps/web/src/server/*.ts` imports `config/config.signed.json` by a relative path.
- The background CI watcher can be reaped; a bounded foreground loop finishes the wait.

**Leg 217, still true:**
- **Prisma's drift check doesn't see a CHECK constraint.** Test that Postgres refuses the row (`23514`, `23503`, `23505`).
- **A schema change:** `prisma format`, `migrate dev --create-only`, edit the SQL, `migrate deploy` locally (test-only), `prisma generate`.
- **`pass` is a forbidden column word;** a secret's column ends in `Hash`.
- Heredoc Python patches fail on curly apostrophes: use the Write tool for scripts.

**Older, still true:**
- **Write, Edit and Bash text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **Arabic catalog strings have no Latin letters.**
- **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **Run vitest from the repo root.**
- **CI scope:** `packages/data` or `packages/core` changes run all 9 jobs; a web-only change runs 7.
- **Main-safe code at Chromium 68:** no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, or CSS `min()`/`max()`.
- **The mutation runner:** `check` mode first; edit no source until `DONE`; run no other tests meanwhile.
- **Web route tests:**
  - give each post its own `x-forwarded-for`;
  - pass dates as parameters;
  - run one file with `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`;
  - `wipe()` deletes `Licence`, `Seat`, `Household`, `Voucher`, `Trial` in that order.

**CI and GitHub:**
- The repo is PRIVATE except during CI. Flip it public before a push to an open PR, a rerun or a PR create; wait about 30 s; flip it private right after; wait about 20 s before the next git call.
- Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back.

**The shell on this PC:**
- Heavy work one at a time; `--workers=2` for e2e.
- Before every pnpm or node tool command: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Docker paths need `MSYS_NO_PATHCONV=1`.
- Python: `newline=""`, `python -X utf8`.
- No `jq` (use `gh --jq`).
- Foreground `sleep` is blocked: use `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no TV binaries, certificates, tokens or addresses, no personal data. Env names only.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each deploy, production migration, store submission and bucket setting needs his one-word OK. A local dev migration is test-only.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs:** none until the build-out steps are done (option C).

## Open decisions and gates
- **Jerusalem in the city list** (Omar's call; not blocking):
  1. leave it out (today);
  2. «القدس» under Palestine;
  3. under Israel.
- **Leg 220's calls (69h; reversible):**
  - the page opens on the city's row, below the switch;
  - "Remove the city" asks first, and keeps the Hijri date and the switch;
  - the countdown's switch lives inside `prayer` (kept on a new city);
  - Off closes a card on show (the sound back);
  - the field names `prayerOff` and `countdown: false`.
- **Leg 219's and 218's calls** (ADR-016 §D and §F "Built in"; reversible until step 34): the licence platforms with `browser`, the voucher rules, the seat rules, the token's life, the limits.
- **For 71c to decide:** whether a second pass extends the latest `until`; env names; product ids per store; where the DPI call's country comes from; CustomID = household id.
- **For 75a:** Paymentwall's required `email` against decision 7 (no email). It may need a line in the LG ticket.
- **For 72a:** what `licenceKey` comes from on a TV with a device ID.
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change 71c and 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 stays open for 69g; step 71 stays open for 71c–71d.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste them from `docs/store/payments-questions.md`. Q5 and Q6 matter to 71c. Consider adding to the LG ticket: "Paymentwall's widget call requires the buyer's email; may our server leave it for the hosted form to ask?"
2. **69h, press these keys** (`pnpm dev`, a source added):
   - Settings › "Prayer times" (row 7): the page opens on "Choose your city", with "Prayer times: On" above it.
   - UP, OK: "Off", the page's one row. OK: On again.
   - Choose Makkah: "Ramadan countdown" and "Remove the city" end the page.
   - OK on "Remove the city": the question, "Cancel" focused. LEFT (RIGHT in Arabic), OK: four rows.
   - `?locale=ar-SA` for Arabic. Screenshots: `artifacts/screenshots/prayer-off-*.png`.
3. **Jerusalem:** answer 1, 2 or 3.
4. **Native read (Arabic):** 69h's 14 strings (`prayer.enabled*`, `prayer.countdown*`, `prayer.remove*` in `apps/tv/src/i18n/ar.ts`), 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, and the earlier lists.
5. **71b1 and 71b2 (no UI):** skim ADR-016 §D and §F "Built in". `pnpm web:dev` plus the `curl` in runbooks/web.md "The licence routes".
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
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names so far: `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET`, `LABLO_LICENCE_KEY`. 71c adds the DPI key and Paymentwall's. He puts the values in Vercel and a gitignored `.env` himself.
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
