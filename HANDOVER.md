# Lablo IPTV: relay leg 218 opening prompt (written by leg 217, 2026-11-30)

You are leg 218 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–216** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69f, 70. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 570 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 217 (this one):**
  - **The LG answered by itself** from 12:50 to about 13:10 (not at 14:40). Today's build (main `c4f3af4`'s app) was installed in place and driven muted.
  - **69g's LG half is run** (`docs/spikes/results.md`, "From the LG TV (2026-11-30)"; commit `42fb8d2`):
    - Settings › "Prayer times" and the city picker with Lablo's own keyboard worked on the TV;
    - **Pause** on live channel 101 paused at the minute, held five minutes, and played the archive from the pause minute at the length's end;
    - **Mute** wrote the `<video>`'s `muted` at the minute with the picture playing on, and "Sound on" gave it back.
    - 69g stays open: the Samsung half, and on the LG a movie's pause, "Resume now", a hide under a card and the Arabic cards.
  - **Step 71a is done** (PR #254, merged as `bfcab92`): the licence's five tables. RELAY 71a has "Refined in leg 217" and "Built in leg 217"; see also architecture.md "Built in step 71a", ADR-016 §G's "Built in step 71a" and runbooks/web.md "The licence's tables".
    - **`apps/web/prisma/schema.prisma`** and migration **`20261130124522_licence_tables`:**
      - `Trial` (`tvIdHash`, `secretHash`, `platform`, `firstSeen`, `lockFrom`);
      - `Household` (`id`, `authHash`, `createdAt`);
      - `Seat` (`id`, `householdId`, `tvIdHash` unique, `labelNonce`, `labelCt`, `addedAt`, `seenAt`);
      - `Licence` (`id`, `householdId` or `tvIdHash`, `kind`, `until`, `store`, `receiptHash`, `voucherHash`, `refundedAt`, `createdAt`; `(store, receiptHash)` unique);
      - `Voucher` (`codeHash`, `kind`, `maxUses`, `uses`, `createdAt`).
    - **Four CHECK constraints written by hand** at the migration's end: `Licence_one_owner`, `Licence_until_by_kind`, `Licence_voucher_by_store`, `Voucher_uses_within_max`. Every foreign key refuses a delete.
    - **A new test guard, `plainSecretColumn`** (`apps/web/test/web-db.ts`): a column named for a secret must end in `Hash`.
    - **The dev migration ran on the local Docker database only.** Nothing is in production; nothing was deployed.
  - **The repo is PRIVATE.**
- **Next: step 71b** (the licence endpoints). First 68g `[needs TV]` and 69g `[needs TV]`, only if a TV answers by itself.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 71** (line ~1837): its "Refine first against" list, 71a's two blocks (above all "For 71b"), **71b**, and 71c–71d for context;
   - step 70's built blocks (70a, 70b, 70c): the protocol and crypto that 71b uses;
   - 72a (the licence worker, the routes' caller);
   - 66g, 67e, 68g, 69g (`[needs TV]`);
   - the last progress rows (legs 216 and 217).
2. **`docs/adr/ADR-016-licence-trial-token-household.md`:** all of it (§A the TV, §B the household, §C the policy, §D the token, §F the routes, §G what the server stores and "Built in step 71a").
3. **For 71b, refine first against:**
   - `apps/web/prisma/schema.prisma` (the five tables);
   - `apps/web/src/server/{http,pair,backup,rate-limit,config,services}.ts` and a route file under `apps/web/src/app/v1/`;
   - `packages/protocol/src/licence.ts` and `rules.ts`; `packages/crypto/src/licence.ts`;
   - `apps/web/test/backup.web.test.ts` (a route test's shape) and `database.web.test.ts`;
   - `e2e/no-plaintext.ts` (71b's done-when: the no-plaintext search covers the new tables);
   - `eslint.config.js:108-143`.

   Write the refinement into RELAY 71b before building. 71b is large (check, redeem, household create, seat add, list and remove, rate limits, the signing key): split it into sub-steps there if one leg won't hold it (for example 71b1: check, the token and its key; 71b2: redeem, household and seats).
4. **Memory:** iptv-web-backend-gotchas (leg 217's Prisma lessons, `pnpm test:web`, route tests' clocks and rate limits), iptv-crypto-gotchas, iptv-zod-protocol-gotchas, iptv-relay-overlap-ci, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-lg-tv-devmode (leg 217's notes), iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, then `694b38d` (RELAY tick 71a), `bfcab92` (PR #254's merge), `8d6719c` (71a), `42fb8d2` (69g's LG half).
   - `origin/main` is `bfcab92`; `origin/relay/iptv-20261101-214120` is `8d6719c` (an ancestor of `bfcab92`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself. Do them first: the LG went quiet within 20 minutes last time.**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. It has main `c4f3af4`'s build. `dist/packages/` still holds that build (71a changed no TV code).
   - **If the LG answers** (mock with `pnpm mock`, `pnpm tv inspect --webos tv`, then mute: memory iptv-lg-tv-devmode has leg 217's key paths):
     - put Asr's "Move the time" back to "Not moved" (Settings › Prayer times › Asr; it is "15 min earlier", alert Off, city Doha);
     - 69g's rest: a Pause on a movie with "Resume now", a hide under a card, the cards in Arabic;
     - 66g's HLS archive: `pnpm mock --fixtures artifacts/217-tools/fixtures-hls` (the `lablo` account HLS only), relaunch Lablo, then RIGHT on the seek bar in an archive;
     - the header's Hijri date, Home's "Coming up for you";
     - watch for a 9 s buffering on live `.ts` about two minutes after an open (seen twice in leg 217, cause unknown).
   - Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv). If it answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box, 68g, and 69g (`__LABLO_TEST__.mute(true)` answers `'device'`; leave the TV's mute as Lablo found it).
   - Otherwise go on.
3. **Step 71b: refine against the code, then build** (standard done; no UI, so no text-fit; a no-plaintext search over the new tables). What 71a left for it:
   - **check** registers or reads the `Trial` row in one statement (the first TV to send a `tvId` claims it; another secret is refused), works out the state, and answers a token signed with `signLicenceToken`;
   - **`lockFrom` is written once,** the later of `firstSeen` and the matching rule's `from`;
   - **the policy** comes from the signed config the server bundles (`config/config.signed.json`, `apps/web/src/server/config.ts`), matched with `@lablo/protocol/rules`. `config/config.json` has no `licence` block yet (step 72 adds it), so today every TV is `exempt`: tests inject a policy;
   - **the signing key** is `LABLO_LICENCE_KEY` (env); development and tests use the dev key (SHA-256 of `LICENCE_DEV_SEED_LABEL`), which a production server must refuse, as it refuses the `fake` store;
   - **redeem** hashes the code's text (`tokenHash` takes only 32-byte values), and makes the licence and counts the use in one statement (the receipt hash is the hash of the code hash and the TV, so a second try by the same TV is a no-op);
   - **household create and seat add:** at most 5 seats, checked in one statement; the TV's own licences move to the household;
   - **seat list and remove;** `seenAt` moves on a seated TV's check;
   - **rate limits** per caller through `rateKey`, as the backup's;
   - **`PLATFORMS` has no `browser`:** decide how the dev app and e2e reach the check (72 needs it).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `bfcab92..HEAD` (grep the added lines for password/secret/token/key patterns, emails, private IPs; `git add -N` new files, then `pnpm exec vitest run test/rights-names.test.ts`). The words "secret", "token" and "key" fill schema names: look for values, not words;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`). A known flake (memory iptv-ci-media-ffmpeg-apt; the text-fit resumed-player Back flake): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head**; tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `694b38d` (RELAY tick 71a), on `bfcab92` (PR #254's merge), on `8d6719c` (71a), on `42fb8d2` (69g's LG half), on `c505ed8` (leg 216's handover).
  - The remote branch is at `8d6719c`; `origin/main` is at `bfcab92`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no production migration. **The local dev database** (Docker `lablo-web-postgres-1`, database `lablo`) is at `20261130124522_licence_tables`.
- **The relay run:** session 217 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`), `apps/web/src/generated/prisma` (regenerated in leg 217 with the five models);
  - `dist/`: leg 216's build of 70c (the app on the LG now);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - leg 217: `mutate71a.py` (41 mutants) and `mutate71a-unit.log`; `testweb71a.log`, `test71a.log`, `lint71a.log`, `typecheck71a.log`; `217-tools/` (`rec.js` and `read.js`: the media and `muted` recorder; `fixtures-hls/`: the mock's fixtures with the `lablo` account HLS only); `screenshots/lg217-*.png`; `mock-217.log`, `inspect-217.log`;
    - older: `mutate70a/b/c.py`, `mutate63a.py` (the base runner), `babel-polys69d.ts`, `escape_lines.py`, the LG tools (`lg-drive.ts`, `200-tools/`, `21L-tools/`).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container left running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left on the live list (muted, English, picture Fit) with main `c4f3af4`'s build. Its prayer settings: city Doha, Asr 15 minutes earlier, every alert Off. Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 217):**
  - **On CI:** PR #254: 7/7 on the first run (engines and media skipped by path; e2e 9m51s and 15m39s, throttled 2m1s, lint 1m20s, unit 3m11s, web 3m7s), merged as `bfcab92`. The web job migrated its own Postgres with `licence_tables` and ran the constraint tests.
  - **Locally:** `pnpm test:web` (114 passed), full `pnpm test` (11,556 passed, 14 skipped), `pnpm lint`, `pnpm typecheck`; mutation 41/41 on the first run.
  - **On the LG** (by the page's own events, with nobody at the TV): Pause and Mute by a prayer alert on live `.ts`, the city picker, the prayer pages.
- **Not verified:**
  - **Nothing writes the licence tables yet** (71b). `pnpm build:web` was not run locally in leg 217 (the typecheck and CI's web job covered it).
  - **69g's rest** (above) and whether the 9 s buffering on live is the TV, the mock or the Wi-Fi.
  - **Samsung's staging host** for the server's DPI calls (ticket Q5). Whether `customId` may be our own id (ticket Q6). Whether `CancelStatus` shows a refund.
  - **Paymentwall's widget host and parameters;** its Payment Status API and test-payment pages are unread.
  - **68d2 through 69f2 on the Samsung;** on the LG the header's Hijri date, the Ramadan countdown, Home's "Coming up for you".
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`).
  - The prayer times against an authority's table; Ramadan 1448's dates against the official Umm al-Qura calendar.
  - **A native read** of the Arabic strings on Omar's list (69f2's 20, 69f1's two, 69e1's 37, 69e2a's 14, 69e2b's six, 69c2's four, the GeoNames credit, leg 206's names).
  - Leg 205's list still stands (MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: the dev migration only (local Docker).

## Gotchas and lessons (still true)
**This leg:**
- **Prisma's drift check doesn't see a CHECK constraint.** A CHECK written by hand into a generated migration still reads "No difference detected". Only a test that has Postgres refuse a broken row holds it: raw `pg` errors carry `{code: '23514', constraint}` (a foreign key `23503`, a unique index `23505`).
- **A schema change:** edit `schema.prisma`, `prisma format`, `pnpm --filter @lablo/web exec prisma migrate dev --name <x> --create-only` (no prompt, not applied), edit the SQL if needed, `prisma migrate deploy` (local dev: test-only), then `prisma generate`.
- **An optional relation defaults to `onDelete: SetNull`:** write `Restrict` where a row must keep its owner.
- **`pass` is a forbidden column word** (a pass's end is `until`). A column named for a secret must end in `Hash` (`plainSecretColumn`); `DiagReport.code` is the listed exception.
- **A web-only PR runs 7 checks** (engines and media are skipped by path), about 16 minutes.
- **A heredoc with a Python patch failed again** (curly apostrophes in test titles: "unexpected EOF"). Nothing was applied. Use the Edit tool for test edits and the Write tool for scripts.
- **The LG answers by day and goes quiet:** do the TV work first, in one go. A usage limit paused leg 217 mid-session; before stopping, take an alert off and end the mock and the inspector.
- **A prayer alert at a chosen minute, by keys:** pick a city whose next prayer is within 30 minutes on the TV's clock (the times show in the TV's zone), then "Move the time". To alert the same prayer again the same day, move its time to a future minute first, then take "Alert" through Off and back (inside the alert's length, Off-then-on fires a card at once, and the card takes every key). Off resets "For" to 10 minutes.
- **OK on `player/seek/0` with the bar showing pauses the stream.**

**Leg 216, still true:**
- **`test/crypto-vectors-bundle.test.ts`'s vm realm holds only the Web APIs handed to it** (`TextEncoder`, `TextDecoder`, `crypto.getRandomValues`, timers).
- **A check over a list of keys needs the right key both first and last** in its tests.
- **The 72a carry-forward:** the backup master is kept in `kv` (`backup.master`) only once the backup worker's `prepare` has run. The licence worker derives it through that path before its first check.
- **A `cd` in a Bash command moves the session's primary directory:** use absolute paths.

**Leg 215, still true:**
- **zod 4: a range issue (`too_big`, `too_small`) doesn't stop a `.check(z.refine(...))`;** only an aborting one does.
- **zod's discriminated unions:** an unknown discriminator gives `invalid_union@<disc>`; a field only another option has is dropped.
- **The no-free-text test** mutates the parsed value. A new request schema joins `REQUESTS` in `licence.test.ts`, and its samples join `SampleSchema`/`SAMPLE_SCHEMAS`.
- **Licence wire decisions (reversible, ADR-016):** Paymentwall's `uid` = `householdId`; `store: 'fake'` is in the protocol and a production server must refuse it; seat ids are 16 random server bytes; a voucher is 12 Crockford characters; a token holds at most 31 days; graceDays is not chosen yet (the ADR's example is 14).
- **Web-fetch agents can quote a page only up to ~40 KB;** treat their summaries as unverified.
- **main.js is at 479.2 of 500 KB (96%);** the next lever is the pairing screen as a lazy file (10.7 KB).

**Web route tests (memory iptv-web-backend-gotchas):** a route with a low rate limit answers 429 inside its own test: give each post its own `x-forwarded-for`. A database test with a pinned clock passes dates as parameters, never Postgres's `now()`. Read rows through Prisma (node-postgres reads `timestamp` as local time). A route's own deps are covered only by a test through the route file. One web test file: `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`. Web mutants that only an e2e catches need `pnpm build:web` first.

**Older, still true:**
- **Write, Edit and the Bash command text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **Arabic catalog strings have no Latin letters.** **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **Run vitest from the repo root.** A new `__LABLO_TEST__` member goes in `test-hook.ts`, `env.d.ts`, `e2e/lablo-test.d.ts`.
- **CI scope:** `apps/tv/src/player`, `apps/tv/src/prayer` or `packages/player` run engines and media; `packages/*/src` and `packages/crypto/test` run engines; `e2e/` runs every e2e job; `packages/data`/`packages/core` or `pnpm-lock.yaml` run all 9.
- **Main-safe code at Chromium 68:** avoid `JSON.stringify`, a `Uint8Array` value, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, CSS `min()`/`max()`. A constant from the protocol index pulls zod into a worker: use a schema-free subpath.
- **Mutation runner:** `check` mode first; a "killed" with every test passing died by an unhandled error; never edit sources until `DONE`.

**Driving the TVs:** keys and shots via `pnpm tv keys|shot|eval --webos`, typing via `artifacts/lg-drive.ts type`; mute Lablo after every launch (`artifacts/21L-tools/mute.js`); `ares-inspect` drops after 25 min to 2 h; end `ares-inspect`, `pnpm mock`, `next start` by pid (ports 9998, 8080, 3100).

**CI and GitHub:** PRIVATE except during CI (public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call). CI runs on pull requests only. One background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file 2>&1; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back. No branch protection on main.

**The shell on this PC:** heavy work one at a time; `--workers=2` for e2e. **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Docker paths: `MSYS_NO_PATHCONV=1`. Python: `newline=""`, `python -X utf8`, patch scripts by the Write tool, `&&` between dependent commands. No `jq` (`gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: `read -t N < /dev/zero`. A foreground wait over 10 minutes moves to the background by itself.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`. `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only. No team, league or broadcaster names.
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK. A migration on the local dev database is test-only: run it and record it.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e, 68g and 69g are `[needs TV]`.

## Open decisions and gates
- **Jerusalem in the city list (Omar's call; not blocking):** 1. leave it out (today); 2. «القدس» / "Jerusalem" under Palestine (East Jerusalem's coordinates); 3. under Israel (GeoNames' own row). A hand entry in `tools/cities/src/hand.ts` plus `pnpm cities` adds it either way.
- **Leg 217's calls (reversible until step 34's production migration; ADR-016 §G and RELAY 71a hold them):**
  - the lock-on date is written once per TV;
  - "last seen" is kept on a seat only;
  - a licence has one owner, a household, or the TV that redeemed a voucher before it had a Lablo code;
  - a voucher's licence has store `voucher`;
  - refunded is a date;
  - no cascade: every foreign key refuses a delete;
  - a `Trial` row is kept for good.
- **For 71b to settle:** a TV whose trial began and that later matches no rule (another country by the geo header): ADR-016 says no rule means the lock is off. Whether a begun trial stays in force is the route's call; write it into the ADR either way.
- **Leg 216's and 215's calls** (ADR-016 and RELAY 70a–70c hold them): the `link` envelope carries the Lablo code; one scrypt salt for every platform; seat labels aren't padded; the first matching licence rule decides; offline past `expiresAt + graceDays` the TV is locked; a token holds at most 31 days.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though all their sub-steps are done; step 69 stays open for 69g; step 71 stays open for 71b–71d.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake; the LG's 9 s buffering on live (watch in step 41's soak).

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste the Samsung and LG tickets from `docs/store/payments-questions.md` (Seller Office and Seller Lounge, 1:1 Q&A). Put each answer under its ticket's "Answers" section, or tell the relay.
2. **Jerusalem (decision above):** answer 1, 2 or 3.
3. **71a (no UI):** skim ADR-016 §G's "Built in step 71a" (seven calls, each reversible until step 34). To see the tables: `pnpm web:db`, then `pnpm test:web`.
4. **69g on the LG:** `docs/spikes/results.md`, "From the LG TV (2026-11-30)". By hand: Settings › "Prayer times" → a prayer's page → "Alert" Pause or Mute, "Move the time" to a minute or two ahead, then play a channel and wait.
5. **70a–70c (no UI):** skim ADR-016 §A, §B and §E. `pnpm sign-config verify` prints "No licence policy: the lock is off on every TV."
6. **69f2, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times": "Hijri date" (Off) and "Adjust the Hijri date" (Umm al-Qura). OK on "Hijri date": On. Back twice to the live list: today's Hijri date by the clock. Or `pnpm exec playwright test e2e/hijri.spec.ts --project=chromium`, then `artifacts/screenshots/hijri-*.png`.
7. **69f1 back to 66c:** as in RELAY's "Built in" blocks and rows 184–214 (unchanged).
8. **Native read (Arabic):** 69f2's 20 strings, 69f1's «الإفطار بعد 2 س 14 د» and «الإمساك بعد 45 د» (is «الإمساك» right when it counts to Fajr, or «الفجر بعد …»?), and the earlier lists in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`, `hijri.*`, `ramadan.*`).
9. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
10. **On the real TVs:**
    - 69g's Samsung half (the TV's own mute, Voice Guide's rule) and its LG rest;
    - the Samsung halves of 66g, 67e, 68g; 68d2–69f2 and the city picker on the Samsung;
    - an HLS archive on the LG; the LG's 2 h soak;
    - on the Samsung: 39s7's inflow rule, step 21's zaps and soak, step 58's Larger text;
    - Audio Guidance (step 86).
11. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`. **LG's ACG:** the app's manifest lists `settings.query` beside `deviceinfo.query`.
12. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (tomorrow);
  - the two store tickets by 3 Dec: **ready to paste in `docs/store/payments-questions.md`**;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names are `DATABASE_URL`, `R2_ACCOUNT_ID` (read at build too), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 token, Object Read & Write on the pairing bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `LABLO_RATE_SECRET` (32+ characters). Also a second, public R2 bucket on a custom domain for the speed file and the test stream. He puts the values in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them). Step 71b adds `LABLO_LICENCE_KEY` (the licence's online signing seed; its public key goes into the config's `licence.tokenKeys`). **Step 34's first production migration now includes the licence's five tables.**
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app. Lablo was left running there (muted), with the city Doha set in Prayer times.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent, the store docs' placeholders;
  - the privacy text must name funnel telemetry, and the chosen city for prayer times (kept on the TV, sealed in the backup);
  - ADR-016 adds the licence's data: per TV, hashes of keys made on the TV, **kept with no end date** (a deleted row would restart the trial); per household, sealed seat labels; licence kind and dates; store receipt hashes. No email and no device ID. A TV that refused the device ID starts a new trial after a reinstall without its backup code, and the consent wording must say so;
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
