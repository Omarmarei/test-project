# Lablo IPTV: relay leg 219 opening prompt (written by leg 218, 2026-11-30)

You are leg 219 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–217** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69f, 70, 71a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 580 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 218 (this one):**
  - **No TV answered** (the LG timed out; the PC was on 192.168.1.x, not Omar's hotspot): 68g and 69g skipped.
  - **Step 71b is split** into **71b1** (the check, the token, its key) and **71b2** (redeem, the household, the seats). RELAY 71b has "Split in leg 218" and "Refined in leg 218".
  - **Step 71b1 is done** (PR #255, merged as `f21ed95`; RELAY 71b1's "Built in leg 218"; architecture.md "Built in step 71b1"; ADR-016 §D's "Built in step 71b1" and §F; runbooks/web.md "The licence check"):
    - **`POST /v1/licence/check`** `{tvId, secret, platform, appVersion}` answers the signed token `{doc, sig}`.
    - **`apps/web/src/server/licence.ts`:** `checkLicence`, `claimTv` (first TV to send a `tvId` claims it; only `tokenHash`es kept; 401 for another secret), `tokenFor` (71b2's routes will answer it too), `lockFromOf` (one `UPDATE … COALESCE … RETURNING`), `countingLicence`, `LICENCE_LIMITS` (`licence-check` 120 per 10 min, `licence-register` 100 new TVs a day, per address via `rateKey`), `LICENCE_TOKEN_LIFE_MS` (7 days), `LICENCE_BODY_MAX_BYTES` (2048), `licenceDeps`, `licenceRoute` (503; logs only the error's kind, or a `LicenceSetupError`'s own message).
    - **`apps/web/src/server/licence-setup.ts`:** `licenceSignerFrom` (`LABLO_LICENCE_KEY`: 43 base64url characters or the seed file's whole line; dev key outside Vercel; on Vercel unset, malformed and the dev key are refused), `licencePolicyFrom` (the bundled `config/config.signed.json`'s `licence` block, or null), `licenceSetupFrom` (refuses a key the policy's `tokenKeys` don't list), `licenceSetup()` (one per process on `globalThis`), `resetLicenceSetup`.
    - **`apps/web/src/app/v1/licence/check/route.ts`:** `POST` and the preflight (`content-type`).
    - **The state's order:** a licence that counts → `licensed`; no rule or a `lock: false` rule → `exempt`; before `lockFrom + trialDays` → `trial`; then `locked`. Today's config has no `licence` block, so every TV reads `exempt` unless licensed.
    - **No schema change, no migration, no TV code.**
  - **71b2 is designed ahead** in RELAY (71b2's "Designed ahead in leg 218"), written while #255's CI ran. Check each point against the code before building.
  - **Found for 72a** (RELAY 72a and ADR-016 §D): a backup code typed on a second TV of the same brand becomes that TV's master, so both TVs derive one `tvId` and share one trial and one seat.
  - **The repo is PRIVATE.**
- **Next: step 71b2** (redeem, household create, seat join, seat list, seat remove). First 68g `[needs TV]` and 69g `[needs TV]`, only if a TV answers by itself.

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 71** (grep `^- \[ \] 71\. `): 71a's "For 71b", 71b's "Refined in leg 218", **71b1's "Built in leg 218"**, and **71b2 with its "Designed ahead in leg 218"**; 71c–71d for context;
   - 72a (its "Found in leg 218" and "From 71b1"), 73a–73c and 74a (the routes' callers);
   - 66g, 67e, 68g, 69g (`[needs TV]`);
   - the last progress rows (legs 217 and 218).
2. **`docs/adr/ADR-016-licence-trial-token-household.md`:** §A, §B, §D (with "Built in step 71b1"), §F (with "Built so far" and "For step 71b2"), §G.
3. **The code 71b2 builds on:**
   - `apps/web/src/server/licence.ts` and `licence-setup.ts` (71b1), `apps/web/src/app/v1/licence/check/route.ts`;
   - `apps/web/test/licence.web.test.ts` (the shape for 71b2's tests: `deps()`, `newTv()`, `household()`, `seat()`, `licence()`, the race stub, the route test with `leaks`) and `licence-setup.test.ts`;
   - `apps/web/e2e/licence.spec.ts`;
   - `packages/protocol/src/licence.ts`, `wire.ts` (`PLATFORMS`, `platform`), `samples.ts` (the `licence.*` samples; `licence.check-browser` is a refusal today), `licence.test.ts` (`REQUESTS`, the no-free-text test);
   - `packages/crypto/src/household.ts` (`householdKeys`, `sealSeatLabel`), `licence.ts`;
   - `apps/web/prisma/schema.prisma` (the five tables) and the migration `20261130124522_licence_tables` (the four CHECKs);
   - `artifacts/mutate71b1.py` (the mutation list's shape; base runner `artifacts/mutate63a.py`).
4. **Memory:** iptv-web-backend-gotchas (leg 218's block: `createMany skipDuplicates`, FOR UPDATE for the seat limit, the race stub, one e2e spec), iptv-zod-protocol-gotchas (a protocol change: samples, `REQUESTS`, the engines job), iptv-crypto-gotchas, iptv-relay-overlap-ci, bg-watcher-memory-reap (leg 218's bounded foreground wait), use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-lg-tv-devmode, iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, then `8b57fa2` (RELAY tick 71b1, leg 218's row, 71b2 designed ahead), `f21ed95` (PR #255's merge), `e89ca75` (71b1), `c385966` (leg 217's handover).
   - `origin/main` is `f21ed95`; `origin/relay/iptv-20261101-214120` is `e89ca75` (an ancestor of `f21ed95`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself. Do them first: the LG went quiet within 20 minutes in leg 217.**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. It has main `c4f3af4`'s build. `dist/packages/` still holds that build (71a and 71b1 changed no TV code).
   - **If the LG answers** (mock with `pnpm mock`, `pnpm tv inspect --webos tv`, then mute: memory iptv-lg-tv-devmode has leg 217's key paths):
     - put Asr's "Move the time" back to "Not moved" (Settings › Prayer times › Asr; it is "15 min earlier", alert Off, city Doha);
     - 69g's rest: a Pause on a movie with "Resume now", a hide under a card, the cards in Arabic;
     - 66g's HLS archive: `pnpm mock --fixtures artifacts/217-tools/fixtures-hls` (the `lablo` account HLS only), relaunch Lablo, then RIGHT on the seek bar in an archive;
     - the header's Hijri date, Home's "Coming up for you";
     - watch for a 9 s buffering on live `.ts` about two minutes after an open (seen twice in leg 217, cause unknown).
   - Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv). If it answers: install today's main, mute Lablo after every launch, then 66g's list on AVPlay, 67e's box, 68g, and 69g (`__LABLO_TEST__.mute(true)` answers `'device'`; leave the TV's mute as Lablo found it).
   - Otherwise go on.
3. **Step 71b2: check the design against the code, then build** (standard done; no UI, so no text-fit; the no-plaintext search covers a sealed label and a voucher code). The design in RELAY 71b2, in short:
   - **Protocol first** (a failing sample test, then the change): a licence platform `tizen | webos | browser` for the licence requests only (`PLATFORMS` stays as telemetry and diagnostics use it); `platform` and `appVersion` added to redeem, `householdSeatRequestSchema` and purchase; `licence.check-browser` becomes accepted; new samples and `REQUESTS` entries. This runs CI's engines job (9 checks, about 16 minutes).
   - **`LicenceDeps.production`** (`VERCEL` set): `browser` → 400 there.
   - **Redeem:** `codeHash` = b64url SHA-256 of the code's text; receipt hash = b64url SHA-256 of `codeHash + ':' + tvIdHash`; one CTE raises `uses` where `uses < maxUses` and no licence has this receipt, and inserts the licence (owner: the seat's household, else the TV). No row: existing receipt → 200 with the token; unknown voucher → 404; used up → 409; a `23505` from two at once read the same way.
   - **Household create and seat join:** one transaction; create inserts the household `ON CONFLICT DO NOTHING`; then `SELECT … FOR UPDATE` its row (unknown → 404, another auth hash → 401), count the seats (5 → 409), insert the seat, move the TV's own licences (`householdId` set, `tvIdHash` null). A TV already seated there gets its label replaced; seated elsewhere → 409. Test three joins at once on a household of four.
   - **Seat list and removal:** need the household's auth, not a seat; `self` marks the caller's; ordered by `addedAt`, then `id`; removing an unknown seat → 404; the removal answers the list.
   - **Rate limits:** redeem 10 an hour; create, join and removal 30 per 10 minutes together; the list 60 per 10 minutes.
   - **Mutation list written before the run** (`artifacts/mutate71b2.py`, from `mutate71b1.py`'s shape).
   - **The e2e** (`apps/web/e2e/licence.spec.ts`): a voucher row by `sql()`, redeemed; a household made, a second TV joined, listed and removed.
   - **Docs:** RELAY 71b2's "Refined" and "Built" blocks, architecture.md "Built in step 71b2", ADR-016 §F, runbooks/web.md "The licence check" (rename it "The licence routes" if it grows).
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race, bg-watcher-memory-reap):
   - a secrets scan of `f21ed95..HEAD` (grep the added lines for password/secret/token/key values, emails, private IPs, 40+ character base64 runs; `git add -N` new files, then `pnpm exec vitest run test/rights-names.test.ts`). "secret", "token" and "key" fill names here: look for values, not words. Test addresses are 192.0.2.x, 203.0.113.x and 10.0.0.x (documentation and test ranges);
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then ONE background watcher; if it is reaped, a bounded foreground loop (memory bg-watcher-memory-reap, leg 218);
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`). A known flake (memory iptv-ci-media-ffmpeg-apt; the text-fit resumed-player Back flake): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head** (a commit made after the push, as in leg 210). This leg's handover and RELAY tick commits are unpushed: they go up with 71b2's push and into its PR; tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `8b57fa2` (RELAY tick 71b1), on `f21ed95` (PR #255's merge), on `e89ca75` (71b1), on `c385966` (leg 217's handover).
  - The remote branch is at `e89ca75`; `origin/main` is at `f21ed95`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no production migration. **The local dev database** (Docker `lablo-web-postgres-1`, database `lablo`) is at `20261130124522_licence_tables` (71b1 added no migration).
- **The relay run:** session 218 of cap 400.
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/.next` (**leg 218's build, with 71b1's route**; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`), `apps/web/src/generated/prisma` (the five licence models);
  - `dist/`: leg 216's build of 70c (the app on the LG now);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media`, `.cache/engines`;
  - `artifacts/`:
    - leg 218: `mutate71b1.py` (101 mutants) and `mutate71b1-unit.log`; `testweb71b1.log`, `test71b1.log`, `lint71b1.log`, `typecheck71b1.log`, `buildweb71b1.log`, `e2eweb71b1.log`;
    - leg 217: `mutate71a.py`, `217-tools/` (`rec.js`, `read.js`; `fixtures-hls/`), `screenshots/lg217-*.png`, `mock-217.log`, `inspect-217.log`;
    - older: `mutate70a/b/c.py`, `mutate63a.py` (the base runner), `babel-polys69d.ts`, `escape_lines.py`, the LG tools (`lg-drive.ts`, `200-tools/`, `21L-tools/`).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left on the live list (muted, English, picture Fit) with main `c4f3af4`'s build. Its prayer settings: city Doha, Asr 15 minutes earlier, every alert Off. Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 218):**
  - **On CI:** PR #255: 7/7 on the first run (engines and media skipped by path; e2e 12m14s and 12m13s, throttled 1m58s, lint 1m37s, unit 3m34s, web 3m23s), merged as `f21ed95`. The web job ran `licence.web.test.ts` against its own Postgres and the e2e spec against its build.
  - **Locally:** `pnpm test:web` (148 passed), full `pnpm test` (11,571 passed, 14 skipped), `pnpm lint`, `pnpm typecheck`, `pnpm build:web` (lists `/v1/licence/check`), `apps/web/e2e/licence.spec.ts` and `backup.spec.ts` against that build; mutation 101/101 (one gap closed after run 1).
  - **The no-plaintext search:** through the route file, every table's rows and the log hold no `tvId` or secret (text, hex, base64 runs), with controls proving the search finds them.
- **Not verified:**
  - **Nothing writes `Household`, `Seat`, `Licence` or `Voucher` through a route yet** (71b2). The licence's 503 on Vercel without a key is tested with `VERCEL=1` locally, never on Vercel.
  - **69g's rest** (a movie's pause, "Resume now", a hide under a card, the Arabic cards) and whether the 9 s buffering on live is the TV, the mock or the Wi-Fi.
  - **Samsung's staging host** for the server's DPI calls (ticket Q5). Whether `customId` may be our own id (ticket Q6). Whether `CancelStatus` shows a refund.
  - **Paymentwall's widget host and parameters;** its Payment Status API and test-payment pages are unread.
  - **68d2 through 69f2 on the Samsung;** on the LG the header's Hijri date, the Ramadan countdown, Home's "Coming up for you".
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`).
  - The prayer times against an authority's table; Ramadan 1448's dates against the official Umm al-Qura calendar.
  - **A native read** of the Arabic strings on Omar's list (69f2's 20, 69f1's two, 69e1's 37, 69e2a's 14, 69e2b's six, 69c2's four, the GeoNames credit, leg 206's names).
  - Leg 205's list still stands (MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none this leg.

## Gotchas and lessons (still true)
**This leg:**
- **The seat limit needs a row lock.** Under READ COMMITTED a count and an insert in one statement let two joins at once both count 4 and both insert. Lock the household's row (`SELECT … FOR UPDATE` in a transaction) and test with three joins at once.
- **Prisma 7's one-statement tools:** `createMany({data: [row], skipDuplicates: true})` is `INSERT … ON CONFLICT DO NOTHING` (read the row again after it); `updateManyAndReturn` updates and returns. A conditional write (`COALESCE`) goes through `$queryRaw … RETURNING`.
- **A race test without threads:** pass `deps.db` a stub that delegates to the real client and does the competing write first inside `$queryRaw` (`licence.web.test.ts`, "answers the stored lock-on date when another check wrote it first").
- **`apps/web/src/server/*.ts` imports `../../../../config/config.signed.json`:** vitest, the typecheck and `next build` bundle it. A test with a good doc and no `sig` is what proves the file is read through `signedConfigSchema`.
- **The background CI watcher was reaped for low memory while idle.** Not restarted; a bounded foreground loop (`for i in 1..9; gh pr checks …; read -t 60 < /dev/zero`) finished the wait.
- **A usage limit paused the leg after the merge;** nothing was lost (the RELAY tick was already committed).
- **`LABLO_LICENCE_KEY`** is now in `.env.example`, the runbook's Vercel table and RELAY step 34's list.

**Leg 217, still true:**
- **Prisma's drift check doesn't see a CHECK constraint.** Only a test that has Postgres refuse a broken row holds it: raw `pg` errors carry `{code: '23514', constraint}` (a foreign key `23503`, a unique index `23505`).
- **A schema change:** edit `schema.prisma`, `prisma format`, `pnpm --filter @lablo/web exec prisma migrate dev --name <x> --create-only`, edit the SQL if needed, `prisma migrate deploy` (local dev: test-only), then `prisma generate`.
- **An optional relation defaults to `onDelete: SetNull`:** write `Restrict` where a row must keep its owner.
- **`pass` is a forbidden column word.** A column named for a secret must end in `Hash` (`plainSecretColumn`); `DiagReport.code` is the listed exception.
- **A heredoc with a Python patch fails on curly apostrophes** in test titles: use the Edit tool for test edits and the Write tool for scripts.
- **The LG answers by day and goes quiet:** do the TV work first, in one go; before stopping, take an alert off and end the mock and the inspector.
- **A prayer alert at a chosen minute, by keys:** pick a city whose next prayer is within 30 minutes on the TV's clock, then "Move the time". To alert the same prayer again the same day, move its time to a future minute first, then take "Alert" through Off and back. Off resets "For" to 10 minutes.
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
- **Licence wire decisions (reversible, ADR-016):** Paymentwall's `uid` = `householdId`; `store: 'fake'` is in the protocol and a production server must refuse it; seat ids are 16 random server bytes; a voucher is 12 Crockford characters; a token holds at most 31 days (the server signs 7); graceDays is not chosen yet (the ADR's example is 14).
- **Web-fetch agents can quote a page only up to ~40 KB;** treat their summaries as unverified.
- **main.js is at 479.2 of 500 KB (96%);** the next lever is the pairing screen as a lazy file (10.7 KB).

**Web route tests (memory iptv-web-backend-gotchas):** a route with a low rate limit answers 429 inside its own test: give each post its own `x-forwarded-for`. A database test with a pinned clock passes dates as parameters, never Postgres's `now()`. Read rows through Prisma (node-postgres reads `timestamp` as local time). A route's own deps are covered only by a test through the route file. One web test file: `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>`. Web mutants that only an e2e catches need `pnpm build:web` first. `licence.web.test.ts`'s `wipe()` deletes the licence tables in foreign-key order (`Licence`, `Seat`, `Household`, `Voucher`, `Trial`).

**Older, still true:**
- **Write, Edit and the Bash command text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **Arabic catalog strings have no Latin letters.** **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **Run vitest from the repo root.** A new `__LABLO_TEST__` member goes in `test-hook.ts`, `env.d.ts`, `e2e/lablo-test.d.ts`.
- **CI scope:** `apps/tv/src/player`, `apps/tv/src/prayer` or `packages/player` run engines and media; `packages/*/src` and `packages/crypto/test` run engines; `e2e/` runs every e2e job; `packages/data`/`packages/core` or `pnpm-lock.yaml` run all 9. A web-only change runs 7.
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
- **Leg 218's calls (reversible until step 34; ADR-016 §D's "Built in step 71b1" holds them):**
  - the state's order: licensed, then exempt, then trial or locked (a licensed TV reads `licensed` where the lock is off);
  - the rule is today's: a TV whose trial began is `exempt` where the lock is off now, and its trial counts on if a lock comes back;
  - a token holds 7 days;
  - 120 checks per 10 minutes and 100 new TVs a day per address;
  - the signing key: refused on Vercel when unset, malformed or the dev key; refused anywhere when the config's `tokenKeys` don't list it.
- **For 72a to decide:** what `licenceKey` is derived from on a TV with a device ID (a typed backup code makes two TVs share a `tvId`).
- **Leg 217's calls** (ADR-016 §G): `lockFrom` written once; "last seen" on a seat only; a licence has one owner; store `voucher`; refunded is a date; no cascade; a `Trial` row kept for good.
- **Leg 216's and 215's calls** (ADR-016 and RELAY 70a–70c): the `link` envelope carries the Lablo code; one scrypt salt for every platform; seat labels aren't padded; the first matching licence rule decides; offline past `expiresAt + graceDays` the TV is locked; a token holds at most 31 days.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though all their sub-steps are done; step 69 stays open for 69g; step 71 stays open for 71b2–71d; 71b stays open for 71b2.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake; the LG's 9 s buffering on live (watch in step 41's soak).

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste the Samsung and LG tickets from `docs/store/payments-questions.md` (Seller Office and Seller Lounge, 1:1 Q&A). Put each answer under its ticket's "Answers" section, or tell the relay.
2. **Jerusalem (decision above):** answer 1, 2 or 3.
3. **71b1 (no UI):** skim ADR-016 §D's "Built in step 71b1" (five calls, each reversible until step 34). By hand: `pnpm web:dev`, then the `curl` in runbooks/web.md "The licence check" answers a token whose doc says `"state":"exempt"`.
4. **71a (no UI):** skim ADR-016 §G's "Built in step 71a". To see the tables: `pnpm web:db`, then `pnpm test:web`.
5. **69g on the LG:** `docs/spikes/results.md`, "From the LG TV (2026-11-30)". By hand: Settings › "Prayer times" → a prayer's page → "Alert" Pause or Mute, "Move the time" to a minute or two ahead, then play a channel and wait.
6. **70a–70c (no UI):** skim ADR-016 §A, §B and §E. `pnpm sign-config verify` prints "No licence policy: the lock is off on every TV."
7. **69f2, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times": "Hijri date" (Off) and "Adjust the Hijri date" (Umm al-Qura). OK on "Hijri date": On. Back twice to the live list: today's Hijri date by the clock. Or `pnpm exec playwright test e2e/hijri.spec.ts --project=chromium`, then `artifacts/screenshots/hijri-*.png`.
8. **69f1 back to 66c:** as in RELAY's "Built in" blocks and rows 184–214 (unchanged).
9. **Native read (Arabic):** 69f2's 20 strings, 69f1's «الإفطار بعد 2 س 14 د» and «الإمساك بعد 45 د» (is «الإمساك» right when it counts to Fajr, or «الفجر بعد …»?), and the earlier lists in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`, `hijri.*`, `ramadan.*`).
10. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
11. **On the real TVs:**
    - 69g's Samsung half (the TV's own mute, Voice Guide's rule) and its LG rest;
    - the Samsung halves of 66g, 67e, 68g; 68d2–69f2 and the city picker on the Samsung;
    - an HLS archive on the LG; the LG's 2 h soak;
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
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names are `DATABASE_URL`, `R2_ACCOUNT_ID` (read at build too), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 token, Object Read & Write on the pairing bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LABLO_RATE_SECRET` (32+ characters) and, **since step 71b1, `LABLO_LICENCE_KEY`**: `pnpm sign-config keygen --out <file outside the repo>` makes it; the file's line goes into Vercel, the printed public key into `config/config.json`'s `licence.tokenKeys`; kept in the password manager and on paper like the config keys. Without it on Vercel the licence routes answer 503. Also a second, public R2 bucket on a custom domain for the speed file and the test stream. He puts the values in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them). **Step 34's first production migration includes the licence's five tables.**
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app. Lablo was left running there (muted), with the city Doha set in Prayer times.
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent, the store docs' placeholders;
  - the privacy text must name funnel telemetry, and the chosen city for prayer times (kept on the TV, sealed in the backup);
  - ADR-016 adds the licence's data: per TV, hashes of keys made on the TV, **kept with no end date** (a deleted row would restart the trial), the first check's platform and time; per household, sealed seat labels and each seat's last check; licence kind and dates; store receipt hashes. No email and no device ID. A TV that refused the device ID starts a new trial after a reinstall without its backup code, and the consent wording must say so;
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
