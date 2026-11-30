# Lablo IPTV: relay leg 217 opening prompt (written by leg 216, 2026-11-30)

You are leg 217 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–215** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69f, 70a. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 560 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 216 (this one): step 70 is done** (70a in leg 215; 70b and 70c here).
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g and 69g skipped.
  - **70b, the TV's licence keys** (PR #252, merged as `8a60805`). RELAY 70b has "Refined in leg 216" and "Built in leg 216"; see also architecture.md "Built in step 70b" and ADR-016 §A.
    - **`packages/crypto/src/licence.ts`**, exported from the index:
      - `licenceKeys(master)` gives `{tvId, secret, tvIdHash}`: `licenceKey = HMAC-SHA256(master, "licence")`; `tvId` and `secret` are b64url HMACs of it under `id` and `secret`; `tvIdHash` is the b64url SHA-256 of tvId's bytes, which equals `tokenHash(tvId)`.
      - `signLicenceToken(doc, secretKey)` gives `{doc, sig}`. `secretKey` is tweetnacl's 64-byte form from `signKeyPairFromSeed(seed)`.
      - `verifyLicenceToken({doc, sig}, tokenKeys)` takes base64url keys as the config lists them. It skips a broken key, answers false for a broken signature, and never throws.
    - **No subpath:** main.js never derives licence keys.
    - **Vectors:** `licence`, `licenceToken` (a pattern signer and the dev licence key) and `licenceVerify`.
  - **70c, the Lablo code's keys** (PR #253, merged as `c4f3af4`). It was built while #252's CI ran. RELAY 70c has the same two blocks; see also architecture.md "Built in step 70c" and ADR-016 §B.
    - **`packages/crypto/src/household.ts`**, exported from the index:
      - `newHouseholdCode()`: 16 random bytes in the backup code's text;
      - `deriveHouseholdKey(code)`: scrypt N=2^15, r=8, p=1 under the one salt `lablo.household.v1` (a household spans brands). It takes only a canonical code; `readBackupCode` reads a typed one first;
      - `householdKeys(key)` gives `{householdId, auth, labelKey}`: HMACs under `household` and `auth`, and HKDF under `label`;
      - `sealSeatLabel` / `openSeatLabel`: `secretbox` of the UTF-8 label, `{nonce, ct}`. Opening gives null for another key, a changed box or bytes that aren't UTF-8;
      - `sealHouseholdLink` / `openHouseholdLink`: the code's text, boxed to the new TV's pairing key as a pairing payload.
    - **Leg 216's call (reversible, ADR-016 §B):** the `link` envelope carries the code, not the key, so a TV that joins by link can show the code in Settings too.
    - **Vectors:** `household` (two codes, one with an Arabic label) and `householdLink`. `test/protocol-crypto.test.ts` checks the seat request, the link payload, and that a 160-byte label fits `sealedLabelSchema` while 161 bytes don't.
    - **`test/crypto-vectors-bundle.test.ts`:** its vm realm now gets `TextDecoder` beside `TextEncoder`.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **69g `[needs TV]`** (skip likewise), **then step 71a** (the licence tables, with a dev migration), then 71b (the endpoints).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 71** (line ~1837): its "Refine first against" list, **71a**, and 71b–71d for context;
   - step 70's built blocks (70a, 70b, 70c): what exists now;
   - 72a (the licence worker, which uses 70b);
   - 68g, 66g, 67e, 69g (`[needs TV]`);
   - the last progress rows (legs 215 and 216).
2. **`docs/adr/ADR-016-licence-trial-token-household.md`:** §A (the TV), §B (the household), §D (the token), §F (the routes) and §G (what the server stores). Also ADR-005 (the backend's limits, amended by ADR-016).
3. **For 71a, refine first against** (RELAY 71's list):
   - `apps/web/prisma/schema.prisma` and its migrations;
   - `apps/web/src/server/{http,pair,backup,rate-limit}.ts`;
   - `apps/web/test/web-db.ts:59-87` (the column-word check) and `database.web.test.ts:67` (the table count);
   - `e2e/no-plaintext.ts`;
   - `eslint.config.js:108-143`.

   Write the refinement into RELAY 71a before building.
4. **Memory:** iptv-web-backend-gotchas (Prisma 7 config, `pnpm test:web`, web mutants need `build:web`), iptv-crypto-gotchas (leg 216's lessons), iptv-zod-protocol-gotchas, iptv-relay-overlap-ci, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-lg-tv-devmode, iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -5` shows this handover's commit, then `348dc1e` (RELAY tick 70c and step 70), `c4f3af4` (PR #253's merge), `cbec031` (70c), `fc867c0` (RELAY tick 70b).
   - `origin/main` is `c4f3af4`; `origin/relay/iptv-20261101-214120` is `cbec031` (an ancestor of `c4f3af4`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. The LG has leg 200's 68d1 build; 68d2 through 70c on a TV are unchecked; an HLS archive (66g) is left. Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main and mute Lablo after every launch. Then check:
     - 66g's list on AVPlay, 67e's box, 68g;
     - My teams and the city picker with the own keyboard;
     - Home's "Coming up for you";
     - Settings › "Prayer times" with an alert (Pause and Mute: 69g), and the Hijri date in the header;
     - 69d's mute: `__LABLO_TEST__.mute(true)` answers `'device'`. Always leave the TV's mute as Lablo found it.
   - Otherwise go on.
3. **Step 71a: refine against the code, then build** (standard done; no UI, so no e2e or text-fit). The plan:
   - the tables: Trial (`tvIdHash`, the secret's hash, platform, first seen, the lock-on date), Household (`householdId`, `auth`'s hash), Licence (kind, until, store, the receipt's hash, refunded), Seat (16 random bytes, the sealed label `{nonce, ct}`, added, seen), Voucher (the code's hash, kind, uses);
   - a dev migration;
   - the guard tests change on purpose: the table count, and still no raw device ID, email, IP address or URL column (web-db's column-word check);
   - ADR-016 §G lists what the server may store;
   - the production migration is step 34's, with Omar's OK.

   **A migration on the local dev database** (Docker `lablo-web-postgres-1`, now at `20261123160000_pair_purpose`) is test-only: run it and record it, no approval needed.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `c4f3af4..HEAD` (grep the added lines for password/secret/token/key patterns, emails, private IPs; `git add -N` new files, then `pnpm exec vitest run test/rights-names.test.ts`). The words "secret", "token" and "key" fill schema names: look for values, not words;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`). A known flake (memory iptv-ci-media-ffmpeg-apt; the text-fit resumed-player Back flake): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head**; tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `348dc1e` (RELAY tick 70c and step 70), on `c4f3af4` (PR #253's merge), on `cbec031` (70c), on `fc867c0` (RELAY tick 70b), on `8a60805` (PR #252's merge), on `3ca024e` (70b).
  - The remote branch is at `cbec031`; `origin/main` is at `c4f3af4`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 216 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 216's build of 70c (`cbec031`'s app);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media` (the generated media: `LABLO_E2E_MEDIA=1` specs run locally), `.cache/engines`;
  - `artifacts/`:
    - leg 216: `mutate70b.py` (28 mutants), `mutate70c.py` (27), their `-unit.log` files, `build70b.log`, `build70c.log`, `test70b.log`, `test70c.log` (its first run: the vm realm's `TextDecoder` failure), `lint70b/70c.log`, `typecheck70b/70c.log`;
    - leg 215: `mutate70a.py`; leg 214: `mutate69f2.py`; leg 213: `mutate69f1.py`, `polar213.ts`; leg 209: `size69e.mjs`, `size69e1.mjs`; leg 208: `babel-polys69d.ts` (the per-file core-js probe); leg 206: `escape_lines.py`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/`); the earlier runners (`mutate63a.py` is the base).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container left running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–216 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 216):**
  - **On CI:**
    - PR #252: 9/9 on the first run (engines 9m18s, media 14m13s, e2e 9m24s and 16m6s, lint 1m52s, unit 3m1s, web 3m19s), merged as `8a60805`;
    - PR #253: 9/9 on the first run (engines 9m59s, media 17m8s, e2e 9m51s and 16m51s, lint 1m48s, unit 2m35s, web 3m18s), merged as `c4f3af4`;
    - the engines job ran the new licence and household vectors on Chromium 68 in the vectors page and its Blob worker.
  - **Locally:**
    - full `pnpm test` (11,508 passed, 14 skipped after 70c), `pnpm lint`, `pnpm typecheck`;
    - `build:tv`: every size unchanged (main.js 479.2 of 500 KB on Tizen, 463.6 on webOS);
    - `e2e/crypto-vectors.spec.ts` in current Chromium;
    - mutation 28/28 (70b, after one gap closed) and 27/27 (70c).
- **Not verified:**
  - **Nothing calls the new functions yet:** the server (71b) and the TV's licence worker (72a) will. The household's scrypt on a real 2020 Samsung: expect seconds, as the backup's (run it in a worker with progress).
  - **Samsung's staging host** for the server's DPI calls (ticket Q5). Whether `customId` may be our own id (ticket Q6). Whether `CancelStatus` shows a refund.
  - **Paymentwall's widget host and parameters;** its Payment Status API and test-payment pages are unread.
  - **69e2a through 69f2 on a TV** (and 68d2–69e1w): no TV answered. 69g: Pause and Mute on both TVs, Voice Guide's rule on the Samsung (`device` mute), the native read.
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`).
  - The prayer times against an authority's table; Ramadan 1448's dates against the official Umm al-Qura calendar.
  - **A native read** of 69f2's 20 strings, 69f1's two, 69e1's 37, 69e2a's 14, 69e2b's six, 69c2's four, the GeoNames credit, leg 206's names: Omar's list.
  - Leg 205's list still stands (official Umm al-Qura calendar, MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, the Samsung halves of 66g, 67e, 68g, an HLS archive on the LG, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **`test/crypto-vectors-bundle.test.ts`'s vm realm holds only the Web APIs handed to it** (`TextEncoder`, `TextDecoder` since 70c, `crypto.getRandomValues`, timers). A crypto function that uses another platform API passes in Node and on the engines but fails there. Hand the API in only if Chromium 68 has it in pages and workers. crypto's `lib: ES2017` tsconfig gets Web API types from `@types/node`, so the typecheck never flags one.
- **A check over a list of keys needs the right key both first and last** in its tests and vectors. Mutation `verify-last-key-only` survived while every case had it last.
- **New `check-vectors.ts` sections flow through to the engines harness and the e2e spec on their own** (both compare against Node's names). Only `vectors.test.ts`'s section list, its count formula and its "catch a changed vector" cases need edits. A clause that fires only on a crafted vector needs a case that makes it fire.
- **The 72a carry-forward:** the backup master is kept in `kv` (`backup.master`) only once the backup worker's `prepare` has run. The licence worker must derive it through that path (the device secret, or the backup code) before its first check.
- **A Bash heredoc holding a Python patch with Arabic and escaped quotes broke** ("unexpected EOF while looking for matching `'`"). Write every patch script with the Write tool, as memory says.
- **A `cd` in a Bash command moves the session's primary directory:** use absolute paths.
- **Two steps per leg works** when the first is small: build the next one uncommitted while CI runs. Draft its RELAY block in a scratch file and insert it after the tick commit (RELAY.md alone).

**Leg 215, still true:**
- **zod 4: a range issue (`too_big`, `too_small`) doesn't stop a `.check(z.refine(...))`;** only an aborting one (`invalid_type`, `invalid_value`) does. A test of "the check runs only on an otherwise valid value" uses `v: 2`.
- **zod's discriminated unions:** an unknown discriminator gives `invalid_union@<disc>`; a field missing from the chosen option gives `invalid_type@<field>`; boolean literals work as discriminators; a field only another option has is dropped, and sign-config calls it a typo.
- **The no-free-text test** mutates the parsed value (`sample.output ?? sample.input`). A new request schema joins `REQUESTS` in `licence.test.ts`, and its samples join `SampleSchema`/`SAMPLE_SCHEMAS` (`protocol.test.ts` wants a valid and an invalid sample for each).
- **`@lablo/protocol/rules` holds the version reading;** data's config-policy imports it. A change there touches the kill rules too.
- **sign-config's `sign` runs `verifyConfig` before writing.**
- **Licence wire decisions (reversible, ADR-016):** Paymentwall's `uid` = `householdId`; `store: 'fake'` is in the protocol and a production server must refuse it (71b/71c); seat ids are 16 random server bytes; a voucher is 12 Crockford characters; a token holds at most 31 days; graceDays is not chosen yet (the ADR's example is 14; it lands with step 72's config block).
- **Web-fetch agents can quote a page only up to ~40 KB;** treat their summaries as unverified.
- **Leg 214's lessons stand:** main.js is at 479.2 of 500 KB (96%; next lever: the pairing screen as a lazy file, 10.7 KB); `i18n.number` groups thousands (a year goes through `shapeDigits`); an Arabic catalog message of placeholders only fails `catalogs.test.ts`; making an argument required lets the typecheck find every caller; a Playwright `textContent()` on a missing test id waits for the test's timeout; `git status` during a mutation run shows the current mutant (never edit sources until `DONE`).

**Leg 213, still true:**
- **The live header is full at Larger text.** Middle slot about 430–450 px in English, about 312 px in Arabic; the header is 56 px high.
- **The text-fit walk runs on the real clock and the mock's real guide,** so a date-bound state gets its own `misfits` check at both sizes in its spec.
- **Several pinned dates in one e2e test:** `page.clock.install({ time })` once (after onboarding), then `page.clock.setSystemTime(time)` + `page.goto(...)`.
- **`writeProfile(page, { player: { options } })` replaces the whole `player` field** (`player.last` too).
- **Wait for `movies-screen` `data-status=ready` and `data-pending=0`** before OK on `movies/grid/0`.
- **A property named `at`** makes Babel add `es.array.at`: name new fields otherwise (`due`).

**Leg 212 and older, still true:**
- **A pinned page clock and live media don't mix** (FROZEN after a jump over 6 s).
- **A new app call to a luna-backed `Platform` method** needs its ACG group in `platforms/webos/appinfo.json`.
- **Chromium's `Intl` time uses a plain space before AM/PM:** cards use a no-break space.
- **The text-fit resumed-player Back flake** comes back on CI now and then: `rerun --failed`.
- **`git merge --ff-only origin/main` fails when a local commit sits on the pushed head:** `git rebase origin/main`.
- **Constants interpolated into `WALK_EXPRESSION`'s template must be declared above it;** a new `describeState` field needs a `typeof` guard. **The local engines self-test takes about 13 minutes.**
- **Mutation runner `check` mode** counts each pattern once; a "killed" with every test passing died by an unhandled error; always run an unmutated control for a fast e2e kill.
- **Write, Edit and the Bash command text decode backslash-u escapes:** build such characters with `String.fromCharCode` or `chr(92)`.
- **Arabic catalog strings have no Latin letters.** **No team, league or broadcaster names** (`test/rights-names.test.ts`).
- **A new `__LABLO_TEST__` member goes in** `test-hook.ts`, `env.d.ts`, `e2e/lablo-test.d.ts`. **Run vitest from the repo root.**
- **settings.js can import main-side modules free; main must never import a settings.js or cities.js module** (types only).
- **CI scope:** `apps/tv/src/player`, `apps/tv/src/prayer` or `packages/player` run engines and media; `packages/*/src` and `packages/crypto/test` run engines; `e2e/` runs every e2e job; `packages/data`/`packages/core` or `pnpm-lock.yaml` run all 9.
- **Main-safe code at Chromium 68:** avoid `JSON.stringify` (+4.9 KB), a `Uint8Array` value, core's `search.ts`/`normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, CSS `min()`/`max()`, `Intl.DisplayNames`. A constant from the protocol index pulls zod into a worker: use a schema-free subpath.
- **The root tsconfig checks `test/` and `e2e/` without JSX;** a module they import must not import `@lablo/ui`. **A new screen that paints text awaits `loadLanguage(lang)` first.**

**Driving the TVs:** `performance.memory` is a coarse bucket (exact heap: `node artifacts/21L-tools/heap.mjs 9998 --gc`); the LG's video is on its own plane; `ares-inspect` drops after 25 min to 2 h; keys and shots via `pnpm tv keys|shot|eval --webos`, RW/FF via `artifacts/lg-drive.ts`; mute Lablo after every launch (`artifacts/21L-tools/mute.js`); end `ares-inspect`, `pnpm mock`, `next start` by pid.

**Build and CSS:** after VirtualList, ListRow, row or tile CSS or list width changes run `pnpm verify:engines --self-test --engine chrome68` before CI. **Budgets now:** Tizen main.js 479.2 of 500 KB (webOS 463.6); settings.js 184.4 of 200; ar.js 62.5; cities.js 114.0; workers: query 117.3, pair 108.1, backup 103.7, config 103.4, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150). A new lazy file needs its `APP_LAZY` line, its loader in main and a loading screen id. Never set ms budgets from this PC.

**CI and GitHub:** PRIVATE except during CI (public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call). CI runs on pull requests only. One background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file 2>&1; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back. `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` when `gh run view --log` is empty. No branch protection on main.

**The shell on this PC:** heavy work one at a time; `--workers=2` for e2e. **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Docker paths: `MSYS_NO_PATHCONV=1`. Python: `newline=""`, `python -X utf8`, patch scripts by the Write tool, `&&` between dependent commands. No `jq` (`gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: `read -t N < /dev/zero`. A foreground wait over 10 minutes moves to the background by itself. Downloads in the job's tmp folder, each in its own empty directory; Python on them with `-I`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`. `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only. No team, league or broadcaster names. Third-party data needs its licence notice beside it and, when it ships, in the app (`GEONAMES_CREDIT`).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK. A migration on the local dev database is test-only.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e, 68g and 69g are `[needs TV]`.

## Open decisions and gates
- **Jerusalem in the city list (Omar's call; not blocking):** 1. leave it out (today); 2. «القدس» / "Jerusalem" under Palestine (East Jerusalem's coordinates); 3. under Israel (GeoNames' own row). A hand entry in `tools/cities/src/hand.ts` plus `pnpm cities` adds it either way.
- **Leg 216's calls (reversible, none blocking; ADR-016 and RELAY 70b/70c hold them):**
  - the `link` envelope carries the Lablo code, not the household key, so every TV in the household can show the code;
  - one scrypt salt for every platform (`lablo.household.v1`);
  - seat labels aren't padded (the server sees a label's length);
  - the 160-byte label limit stays in protocol only;
  - no crypto subpath for the licence or household code (workers only).
- **Leg 215's calls (reversible, none blocking; ADR-016 holds them):** the first matching licence rule decides, and none means the lock is off; before its first token, a TV counts the trial from its own first start; offline past `expiresAt + graceDays`, the TV is locked (Settings and the rest stay open); a token holds at most 31 days; Paymentwall's `uid` is the `householdId`; a voucher is 12 Crockford characters; a seat label is sealed (at most 160 bytes); the server's one outbound host is `checkoutapi.samsungcheckout.com`.
- **Leg 214's and 213's calls:** as listed in RELAY's rows (the Hijri field, the header's date, the countdown's place, Suhoor «الإمساك بعد …»).
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though all their sub-steps are done; step 69 stays open for 69g. Step 70 is now ticked.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake.

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste the Samsung and LG tickets from `docs/store/payments-questions.md` (Seller Office and Seller Lounge, 1:1 Q&A). Put each answer under its ticket's "Answers" section, or tell the relay.
2. **Jerusalem (decision above):** answer 1, 2 or 3.
3. **70b and 70c (no UI):** skim ADR-016 §A and §B ("Built in step 70b/70c"), above all the call that the `link` envelope sends the Lablo code itself. To see the vectors pass: `pnpm exec vitest run packages/crypto test/protocol-crypto.test.ts`.
4. **70a (no UI):** skim ADR-016 §E (offline: locked after the token's life plus `graceDays`) and §G (the hosts). `pnpm sign-config verify` prints "No licence policy: the lock is off on every TV."
5. **69f2, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (no city needed): "Hijri date" (Off) and "Adjust the Hijri date" (Umm al-Qura). OK on "Hijri date": On. Back twice to the live list: today's Hijri date by the clock; OK on channel 1: the date before the clock on the info bar. "Adjust the Hijri date" RIGHT: "1 day ahead"; LEFT twice: "1 day behind". `?locale=ar-SA`: «التاريخ الهجري». Or `pnpm exec playwright test e2e/hijri.spec.ts --project=chromium`, then `artifacts/screenshots/hijri-*.png`.
6. **69f1, 69e2b, 69e2a, 69e1, 69e1w, 69d, 69c2, 69a–69c1, 68f:** as in RELAY's "Built in" blocks and leg 214's list (unchanged). Or `pnpm exec playwright test e2e/ramadan.spec.ts --project=chromium`; `LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/prayer-media.spec.ts --project=playback-media`.
7. **Native read (Arabic):** 69f2's 20 strings (the month names «ربيع الآخر», «جمادى الآخرة»; «التاريخ الهجري», «مفعّل»/«متوقف», «تعديل التاريخ الهجري», «متأخر يومًا»/«متقدم يومًا»), 69f1's «الإفطار بعد 2 س 14 د» and «الإمساك بعد 45 د» (is «الإمساك» right when it counts to Fajr, or «الفجر بعد …»?), and the earlier lists in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`, `hijri.*`, `ramadan.*`).
8. **Earlier "press these keys"** for 68e2 back to 66c: as in leg 205's list (RELAY rows 184–205).
9. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
10. **On the real TVs:**
    - 69e2b's Pause and Mute and 69d's mute (69g);
    - the countdowns and the Hijri date;
    - the Samsung halves of 66g, 67e, 68g;
    - 68d2–69f2 and the city picker;
    - an HLS archive on the LG; the LG's 2 h soak;
    - on the Samsung: 39s7's inflow rule, step 21's zaps and soak, step 58's Larger text;
    - Audio Guidance (step 86).
11. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`; the Arabic texts' native read (RELAY rows for 64b through 69f2). **LG's ACG:** the app's manifest lists `settings.query` beside `deviceinfo.query`.
12. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY.md, "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (tomorrow);
  - the two store tickets by 3 Dec: **ready to paste in `docs/store/payments-questions.md`**;
  - the publishing company and counsel by 5 Dec;
  - **step 34's accounts and keys by 10 Dec:** RELAY step 34's "Exactly what Omar creates" list. The Vercel names are `DATABASE_URL`, `R2_ACCOUNT_ID` (read at build too), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (an R2 token, Object Read & Write on the pairing bucket only), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `LABLO_RATE_SECRET` (32+ characters). Also a second, public R2 bucket on a custom domain for the speed file and the test stream. He puts the values in Vercel and a gitignored `.env` himself (`apps/web/.env.example` lists them). Step 71 adds `LABLO_LICENCE_KEY` (the licence's online signing seed; its public key goes into the config's `licence.tokenKeys`).
- **At the LG TV:** read Dev Mode's "Remain Session", and extend it in the Developer Mode app. Lablo was left running there (muted).
- **Samsung:** back up `C:\Users\Omarm\SamsungCertificate\lablo-dev\author.p12`. A signed `.wgt` needs the Tizen CLI + `TIZEN_SIGNING_PROFILE`.
- **Trademark clearance** (US, CA, AE, SA) and domains for "Lablo".
- **Counsel:**
  - the ToS and privacy text for a paid app (the terms still say "free of charge"), the refund policy, the DMCA agent, the store docs' placeholders;
  - the privacy text must name funnel telemetry, and the chosen city for prayer times (kept on the TV, sealed in the backup);
  - ADR-016 adds the licence's data: per TV, hashes of keys made on the TV; per household, sealed seat labels; licence kind and dates; store receipt hashes. No email and no device ID. A TV that refused the device ID starts a new trial after a reinstall without its backup code, and the consent wording must say so;
  - the speed test downloads up to 25 MB per check;
  - About will need the adhan-js MIT notice only if its data ships (today test data only);
  - **GeoNames (CC BY 4.0) is credited** on About and in the terms (`GEONAMES_CREDIT`).
- **GitHub billing:** CI on the private repo was refused on 2026-11-27; keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-three CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`.
  - 58–60: `pnpm verify` runs in five parts in CI; the budget line omits lazy files (200 KB); `pnpm release:check` is missing from the commands table.
  - Candidates 61–71: the repo's visibility rule; the text-fit check as the gate for any new screen or row; row or list CSS changes run `pnpm verify:engines --self-test` before CI; a screen that paints text awaits `loadLanguage` first; a new overlay root waits while the gate shows and joins the text-fit walk; CLAUDE.md's "run `verify:engines --self-test` locally after changes to … workers or boot code" against legs relying on CI's engines job; a new data worker's four registrations; a full e2e after a protocol sample change runs `pnpm build:tv` first; Arabic catalog strings carry no Latin letters (and need an Arabic one); `pnpm web:stand-ins`/`LABLO_STAND_INS=1` and `apps/web`'s `fetch` rule; `pnpm web:r2-config` and a Vercel build's `R2_ACCOUNT_ID`.
  - Candidate 72 (leg 203): no team, league or broadcaster names in code, tests or store copy; `test/rights-names.test.ts` enforces it.
  - Candidate 73 (leg 206): `pnpm cities` regenerates the city list by hand (never CI); a new lazy file's `import()` lives in main, its screens are painted through the component it gives, with a loading screen id of its own.
