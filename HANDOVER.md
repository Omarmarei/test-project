# Lablo IPTV: relay leg 216 opening prompt (written by leg 215, 2026-11-30)

You are leg 216 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**:
- a paid app: a 6-week trial from each TV's install, then a lock, with purchase in the launch build;
- 14 new features;
- Samsung 2020 and up;
- the build retargeted to Chromium 68 (step 61: done).

**v1** is git tag `v1` at `daa8d58`: never move or delete it. A built copy is in `D:/Claude Code PlayGround/Lablo-v1/`. RELAY.md's "Phase 2: Omar's decisions" (above the steps) holds his nine decisions. Phases 11–19 hold steps 60–86.

## Status
- **Legs 1–214** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69f. Detail of older steps is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 550 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows. Grep the rest.
- **Leg 215 (this one):**
  - **TVs:** none answered (the LG timed out; the PC is on 192.168.1.x, not Omar's hotspot). 68g and 69g skipped.
  - **70a refined, built and merged** (RELAY 70a's "Refined in leg 215" and "Built in leg 215"; architecture.md "Designed in step 70a"):
    - **`docs/adr/ADR-016-licence-trial-token-household.md`** (ADR-005 marked amended; the ADR index):
      - a trial per TV from the server's first sight;
      - the policy in the signed config: the first matching rule decides, none means the lock is off, and `from` gives a late switch-on its full trial;
      - the state in a token signed online, holding at most 31 days;
      - a household of 5 TVs behind a Lablo code;
      - the TV's clock: the later of its own clock and the largest `serverNow` seen, plus the running time counted since;
      - offline past `expiresAt + graceDays`: locked;
      - the routes table (§F), the store hosts (§G).
    - **`packages/protocol/src/licence.ts`:**
      - requests `licenceCheckRequestSchema`, `licenceRedeemRequestSchema`, `householdSeatRequestSchema` (one shape for create and join), `seatListRequestSchema`, `seatRemoveRequestSchema`, `purchaseRequestSchema` (`samsung` or `fake`), `paymentStartRequestSchema` (Paymentwall);
      - answers `seatListResponseSchema`, `paymentStartResponseSchema`, `licenceTokenResponseSchema` (`{doc, sig}`);
      - `licenceTokenDocSchema`, a union on `state` (`trial` with `trialEnds`, `licensed` with `pass {until}` or `lifetime`, `locked`, `exempt`);
      - the constants (`LICENCE_SEATS_MAX` 5, `LICENCE_TOKEN_MAX_DAYS` 31, `SEAT_LABEL_MAX_BYTES` 160, `LICENCE_DEV_SEED_LABEL` `lablo.licence.dev-key.v1`).
    - **`packages/protocol/src/config.ts`:** `ruleId` and `ruleMatch`, shared by the kill rules and `licenceRule` (`{id, match, lock: true, from}` or `{id, match, lock: false}`); `licencePolicy` (`rules` ≤ 100, `trialDays` 1–365, `graceDays` 0–90, `tokenKeys` 1–4); `configDocSchema.licence`, optional. **`config/config.json` has no `licence` block yet** (step 72 adds it).
    - **`packages/protocol/src/rules.ts`** = `@lablo/protocol/rules`, schema-free:
      - `versionParts` and `compareVersions` (moved from data's config-policy, which imports and re-exports them), `matchesRule`, `licenceRuleFor`, `trialEndsAt`, `RULE_DAY_MS`;
      - in package.json's exports and eslint's entry-point list.
    - **sign-config:**
      - `licenceDevPublicKey()`;
      - `docProblems` refuses a duplicate rule id, a rule after a catch-all, and a duplicate token key;
      - `keyProblems(doc, keys)`, run by `verifyConfig`, refuses a token key that signs the config, and the dev licence key under production keys;
      - `sign` runs `verifyConfig` before writing;
      - `verify` prints a licence line.
    - **`docs/store/payments-questions.md`:** the two tickets, ready to paste (Samsung 6 questions, LG 5), with an Answers section. Listed in docs/store/README.md.
    - **Checks:**
      - 88 new protocol samples (licence 63, config 25), run on Chromium 68 by CI's engines job;
      - `licence.test.ts`'s no-free-text test;
      - mutation `artifacts/mutate70a.py`: 91/92, the survivor `rules-fourth-part` equivalent.
  - **PR #251, merged as `a67735d`.** CI 9/9 on the first run.
  - **The repo is PRIVATE.** Nothing deployed, no migration.
- **Next: 68g `[needs TV]`** (skip when no TV answers), **69g `[needs TV]`** (skip likewise), **then step 70b** (the TV's licence keys), then 70c (the Lablo code's keys).

## Read first
1. **RELAY.md:**
   - "Phase 2: Omar's decisions";
   - the "Standard done" block at the top of phase 11;
   - **step 70** (line ~1703): "Refine first against", 70a's refinement and built blocks (what exists now), **70b** and 70c;
   - 68g, 66g, 67e, 69g (`[needs TV]`);
   - the last progress rows (legs 214 and 215).
2. **`docs/adr/ADR-016-licence-trial-token-household.md`**, sections A (the TV's keys: what 70b builds), B (the household: 70c), D (the token) and E (on the TV). Also ADR-006 (the backup's master) and ADR-013.
3. **For 70b, refine first against:**
   - `packages/crypto/src/backup.ts` (`backupKeys`, `tokenHash`), `sign.ts` (`verifySignature`, `signDetached`, `signKeyPairFromSeed`), `check-vectors.ts`, `index.ts`;
   - `test/make-vectors.ts` and `test/vectors.json` (the shared vectors, computed with Node's crypto, never through the package);
   - `test/vectors.test.ts`, `apps/tv/src/vectors/` (the vectors page the engines job runs);
   - `packages/data/src/backup-service.ts:619-635` (where the master is kept);
   - `packages/protocol/src/licence.ts`.

   Write the refinement into RELAY 70b before building.
4. **Memory:** iptv-crypto-gotchas (regenerate vectors, subpath entries for main.js), iptv-zod-protocol-gotchas (leg 215's zod lessons), iptv-tv-bundle-polyfills, iptv-relay-overlap-ci, use-write-tool-for-doc-batches, write-tool-raw-unicode-escapes, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, iptv-lg-tv-devmode, iptv-samsung-tv, iptv-tv-autonomous-muted.

## Next steps, in order
1. **Check the state.**
   - `git -C "<wt>" status` is clean.
   - `git -C "<wt>" log --oneline -4` shows this handover's commit, then `8b5a1fe` (RELAY tick 70a, leg 215's row), `a67735d` (PR #251's merge), `63f8de7` (70a).
   - `origin/main` is `a67735d`; `origin/relay/iptv-20261101-214120` is `63f8de7` (an ancestor of `a67735d`: the next push is a fast-forward, no force).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **TV halves, only if a TV answers by itself:**
   - LG: `tools/tv/node_modules/.bin/ares-device.CMD --system-info --device tv`. The LG has leg 200's 68d1 build; 68d2 through 69f2 on a TV are unchecked; an HLS archive (66g) is left. Try the Samsung only when the PC is on Omar's hotspot (10.157.x; memory iptv-samsung-tv).
   - If the Samsung answers: install today's main and mute Lablo after every launch. Then check:
     - 66g's list on AVPlay, 67e's box, 68g;
     - My teams and the city picker with the own keyboard;
     - Home's "Coming up for you";
     - Settings › "Prayer times" with an alert (Pause and Mute: 69g), and the Hijri date in the header;
     - 69d's mute: `__LABLO_TEST__.mute(true)` answers `'device'`. Always leave the TV's mute as Lablo found it.
   - Otherwise go on.
3. **Step 70b: refine against the code, then build** (standard done; no UI, so no e2e or text-fit). Write the refinement into RELAY 70b first. The plan from ADR-016 §A:
   - `licenceKey = HMAC-SHA256(master, "licence")`;
   - `tvId = b64url(HMAC-SHA256(licenceKey, "id"))`;
   - `secret = b64url(HMAC-SHA256(licenceKey, "secret"))`;
   - `tvIdHash = tokenHash(tvId)` (b64url SHA-256 of tvId's 32 bytes, as the token's `tvIdHash`);
   - the token check: `verifySignature(utf8(doc), fromBase64Url(sig), tokenKeys)`, before the protocol parse. crypto can't import protocol, so the worker (72a) does the parse;
   - a signing helper for the server and the dev licence key (seed = SHA-256 of `LICENCE_DEV_SEED_LABEL`);
   - shared vectors in `test/vectors.json` through `test/make-vectors.ts`, checked in `check-vectors.ts`, so the vectors page proves them on Chromium 68 in CI's engines job.
   - Decide in the refinement whether the licence key's module needs its own subpath (`@lablo/crypto/licence`) for a zod-free licence worker.
4. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race):
   - a secrets scan of `a67735d..HEAD` (grep the added lines for password/secret/token/key patterns, emails, private IPs; `git add -N` new files, then `pnpm exec vitest run test/rights-names.test.ts`). The words "secret", "token" and "key" fill schema names: look for values, not words;
   - make the repo public, wait about 30 s, push, `gh pr create`. Wait about 20 s, check the checks show as pending, then start ONE background watcher;
   - **on green:** merge (merge commit, branch kept: `gh pr merge N --merge`, or `gh api -X PUT repos/Omarmarei/Lablo/pulls/N/merge -f merge_method=merge` after a GraphQL 500), then make the repo private at once;
   - **on red:** make it private first. Read the job log (`gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs`). A known flake (memory iptv-ci-media-ffmpeg-apt; the text-fit resumed-player Back flake): public again, `gh run rerun <run> --failed`. A real failure: fix, commit, public again, push;
   - wait about 20 s, `git fetch`, then `git merge --ff-only origin/main`, **or `git rebase origin/main` when local commits sit on the pushed head**; tick the step, add the leg's row, commit;
   - **the 3 riskiest changes** go in the final report (standing merge rule).

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.
  - Local: this handover's commit on `8b5a1fe` (RELAY tick 70a, leg 215's row), on `a67735d` (PR #251's merge), on `63f8de7` (70a), on `dff9202` (leg 214's handover).
  - The remote branch is at `63f8de7`; `origin/main` is at `a67735d`.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing is in production:** no deploy and no migration. The dev database is at `20261123160000_pair_purpose`.
- **The relay run:** session 215 of cap 400.
- **Gitignored but present:**
  - `node_modules` (incl. `tools/cities/node_modules`), `apps/web/.env`, `apps/web/.next` (leg 182's build; a local `pnpm e2e:web` needs `LABLO_E2E_R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef`);
  - `dist/`: leg 215's build of 70a (`63f8de7`'s app);
  - `.cache/geonames/`, `.cache/fixtures`, `.cache/media` (the generated media: `LABLO_E2E_MEDIA=1` specs run locally), `.cache/engines`;
  - `artifacts/`:
    - leg 215: `mutate70a.py` (92 unit mutants, `check` mode), `mutate70a-unit.log`, `mutate70a-rerun.log`, `build70a.log`, `test70a.log`, `lint70a.log`, `typecheck70a.log`;
    - leg 214: `mutate69f2.py`; leg 213: `mutate69f1.py`, `polar213.ts`; leg 209: `size69e.mjs`, `size69e1.mjs`; leg 208: `babel-polys69d.ts` (the per-file core-js probe); leg 206: `escape_lines.py`; the LG tools (`artifacts/lg-drive.ts`, `artifacts/200-tools/`, `artifacts/21L-tools/`); the earlier runners (`mutate63a.py` is the base).
- **Docker:** `lablo-web-postgres-1` is up. The stand-ins are stopped; no engine container left running.
- **The Samsung's raw lab logs** are at `D:/tmp/lablo-samsung/artifacts/lab-logs/`, outside the repo. Its scripts hold the TV's address: never copy them in.
- **The LG:** Lablo was left running on the TV by leg 200 (muted, channel 1 full screen, picture Fit, English). Legs 201–215 didn't touch it. Nothing runs on the PC: no mock, inspector, watcher, vitest, Playwright or `next start`.

## Verified vs not
- **Verified (leg 215):**
  - **On CI:** PR #251 9/9 on the first run (engines 9m54s, media 14m56s, lint 1m33s, unit 3m15s, web 3m5s; e2e and throttled green), merged as `a67735d`. The engines job ran the 88 new samples on Chromium 68 through the vectors page.
  - **Locally:**
    - full `pnpm test` (11,447 passed, 14 skipped), `pnpm lint`, `pnpm typecheck`;
    - `build:tv`: main.js 479.2 of 500 KB on Tizen (unchanged), 463.6 on webOS; config worker 103.4 (+1.1); pair worker 108.1 (+1.1);
    - mutation 91/92;
    - the stores' pages, read by two web-fetch agents with verbatim quotes, now quoted in ADR-016 (Samsung: the DPI host, DEV/PRD, "Do not expose this key"; Paymentwall: the pingback's parameters, types 0 and 2, `OK`, `216.127.71.0/24`, signature v2/v3).
- **Not verified:**
  - **Samsung's staging host** for the server's DPI calls (no page names it: ticket Q5). Whether `customId` may be our own id (the pages disagree: ticket Q6). Whether `CancelStatus` shows a refund (the pages disagree).
  - **Paymentwall's widget host and parameters** (its widget page shows only SDK calls; the Smart TV SDK's script is at `api.paymentwall.com`). Its Payment Status API and test-payment pages are unread.
  - **69e2a through 69f2 on a TV** (and 68d2–69e1w): no TV answered. 69g: Pause and Mute on both TVs, Voice Guide's rule on the Samsung (`device` mute), the native read.
  - **The webOS `settings.query` group on the LG** (webOS 6 ignores `requiredACG`).
  - The prayer times against an authority's table; Ramadan 1448's dates against the official Umm al-Qura calendar.
  - **A native read** of 69f2's 20 strings, 69f1's two, 69e1's 37, 69e2a's 14, 69e2b's six, 69c2's four, the GeoNames credit, leg 206's names: Omar's list.
  - Leg 205's list still stands (official Umm al-Qura calendar, MWL/ISNA/Egypt/Karachi primary tables, the engines' bidi probe, the Samsung halves of 66g, 67e, 68g, an HLS archive on the LG, real providers, the stores' answers, every leg estimate).
- Migrations and deploys: none.

## Gotchas and lessons (still true)
**This leg:**
- **zod 4: a range issue (`too_big`, `too_small`) doesn't stop a `.check(z.refine(...))`;** only an aborting one (`invalid_type`, `invalid_value`) does. A test of "the check runs only on an otherwise valid value" uses `v: 2`.
- **zod's discriminated unions:**
  - an unknown discriminator gives `invalid_union@<disc>`;
  - a field missing from the chosen option gives `invalid_type@<field>`;
  - boolean literals work as discriminators (`lock`);
  - a field only another option has is dropped, and sign-config calls it a typo.
- **The no-free-text test** mutates the parsed value (`sample.output ?? sample.input`), since a dropped field accepts anything. A new request schema joins `REQUESTS` in `licence.test.ts`, and its samples join `SampleSchema`/`SAMPLE_SCHEMAS` (`protocol.test.ts` wants a valid and an invalid sample for each).
- **`@lablo/protocol/rules` now holds the version reading;** data's config-policy imports it. A change there touches the kill rules too (config-policy.test covers it).
- **sign-config's `sign` runs `verifyConfig` before writing,** so a key problem leaves the signed file untouched.
- **Licence wire decisions (reversible, ADR-016):**
  - Paymentwall's `uid` = `householdId`, so a household exists before any purchase;
  - `store: 'fake'` is in the protocol, and a production server must refuse it (71b/71c);
  - seat ids are 16 random server bytes;
  - a voucher is 12 Crockford characters;
  - a token holds at most 31 days; graceDays is not chosen yet (the ADR's example is 14; it lands with step 72's config block).
- **Web-fetch agents can quote a page only up to ~40 KB;** the rest comes back as a summary, which they mark. Treat the summary's claims as unverified (Samsung's refund wording disagreed between the two).
- **Leg 214's lessons stand:** main.js is at 479.2 of 500 KB (96%; next lever: the pairing screen as a lazy file, 10.7 KB); `i18n.number` groups thousands (a year goes through `shapeDigits`); an Arabic catalog message of placeholders only fails `catalogs.test.ts`; making an argument required lets the typecheck find every caller; a Playwright `textContent()` on a missing test id waits for the test's timeout; write every patch script with the Write tool or a quoted Python heredoc; `git status` during a mutation run shows the current mutant (never edit sources until `DONE`).

**Leg 213, still true:**
- **The live header is full at Larger text.** Middle slot about 430–450 px in English, about 312 px in Arabic; the header is 56 px high. Size candidates in place (`page.evaluate`: set `textContent`, read `scrollWidth`).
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
- **CI scope:** `apps/tv/src/player`, `apps/tv/src/prayer` or `packages/player` run engines and media; `e2e/` runs every e2e job; `packages/data`/`packages/core` or `pnpm-lock.yaml` run all 9.
- **Main-safe code at Chromium 68:** avoid `JSON.stringify` (+4.9 KB), a `Uint8Array` value, core's `search.ts`/`normalize.ts`, `flat`/`flatMap`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled`, `hasOwn`, CSS `min()`/`max()`, `Intl.DisplayNames`. A constant from the protocol index pulls zod into a worker: use a schema-free subpath.
- **The root tsconfig checks `test/` and `e2e/` without JSX;** a module they import must not import `@lablo/ui`. **A new screen that paints text awaits `loadLanguage(lang)` first.**

**Driving the TVs:** `performance.memory` is a coarse bucket (exact heap: `node artifacts/21L-tools/heap.mjs 9998 --gc`); the LG's video is on its own plane; `ares-inspect` drops after 25 min to 2 h; keys and shots via `pnpm tv keys|shot|eval --webos`, RW/FF via `artifacts/lg-drive.ts`; mute Lablo after every launch (`artifacts/21L-tools/mute.js`); end `ares-inspect`, `pnpm mock`, `next start` by pid.

**Build and CSS:** after VirtualList, ListRow, row or tile CSS or list width changes run `pnpm verify:engines --self-test --engine chrome68` before CI. **Budgets now:** Tizen main.js 479.2 of 500 KB (webOS 463.6); settings.js 184.4 of 200; ar.js 62.5; cities.js 114.0; workers: query 117.3, pair 108.1, backup 103.7, config 103.4, ingest 101.9, epg 79.7, telemetry 44.8, extras 36.6 (each of 150). A new lazy file needs its `APP_LAZY` line, its loader in main and a loading screen id. Never set ms budgets from this PC.

**CI and GitHub:** PRIVATE except during CI (public before a push to an open PR, a rerun or a PR create; wait about 30 s; private right after; wait about 20 s before the next git call). CI runs on pull requests only. One background watcher: `until gh pr checks N --repo Omarmarei/Lablo > file 2>&1; grep -q -E "pass|fail" file && ! grep -q -E "pending|in_progress|queued" file; do read -t 45 < /dev/zero; done`. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back. `gh api repos/Omarmarei/Lablo/actions/jobs/<id>/logs` when `gh run view --log` is empty. No branch protection on main.

**The shell on this PC:** heavy work one at a time; `--workers=2` for e2e. **Smart App Control:** before every pnpm or node tool command, `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Docker paths: `MSYS_NO_PATHCONV=1`. Python: `newline=""`, `python -X utf8`, patch scripts by the Write tool or a quoted heredoc, `&&` between dependent commands. No `jq` (`gh --jq`). `rm` on a shell variable is refused. Foreground `sleep` is blocked: `read -t N < /dev/zero`. Downloads in the job's tmp folder, each in its own empty directory; Python on them with `-I`.

## Working rules
- Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
- **Commits:** a scoped `git add`, then `git diff --cached --name-only`. `git commit -F -` with the session's attribution lines. Never a bare `git stash`.
- **Keep the repo publish-safe:** no secrets, no LG or Samsung binaries or certificates, no personal data, no TV tokens or addresses. Env names only. No team, league or broadcaster names. Third-party data needs its licence notice beside it and, when it ships, in the app (`GEONAMES_CREDIT`).
- **IPTV PRs merge on green CI without Omar** (merge commit, branch kept). Never merge on red. A red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. Each production deploy, migration, store submission, and applying the buckets' settings needs his one-word OK.
- **CLAUDE.md:** edits need Omar's direct word.
- **TVs, autonomous and muted:** never ask Omar to act at a TV; use one only when it answers by itself; mute Lablo after every launch; no Wake-on-LAN at night; never soak his real provider. Steps 66g, 67e, 68g and 69g are `[needs TV]`.

## Open decisions and gates
- **Jerusalem in the city list (Omar's call; not blocking):** 1. leave it out (today); 2. «القدس» / "Jerusalem" under Palestine (East Jerusalem's coordinates); 3. under Israel (GeoNames' own row). A hand entry in `tools/cities/src/hand.ts` plus `pnpm cities` adds it either way.
- **Leg 215's calls (reversible, none blocking; ADR-016 holds them):**
  - the first matching licence rule decides, and none means the lock is off;
  - before its first token, a TV counts the trial from its own first start;
  - offline past `expiresAt + graceDays`, the TV is locked (Settings and the rest stay open);
  - a token holds at most 31 days;
  - Paymentwall's `uid` is the `householdId`, so a household comes before any purchase;
  - a voucher is 12 Crockford characters; a seat label is sealed (at most 160 bytes);
  - the server's one outbound host is `checkoutapi.samsungcheckout.com` (Paymentwall only calls in).
- **Leg 214's and 213's calls:** as listed in RELAY's rows (the Hijri field, the header's date, the countdown's place, Suhoor «الإمساك بعد …»).
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though all their sub-steps are done; step 69 stays open for 69g; step 70 stays open for 70b and 70c.
- **The pairing screen as a lazy file** (10.7 KB): the next lever for main.js (96%).
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76. **The beta route per store** (step 46): Omar's.
- **Later fixes without a step:** a reference check of Lablo's server on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages can outlast the ladder (Samsung); the `tv-data-engine-extras` test's real timers; the text-fit walk's XX:59 trap and its resumed-player Back flake.

## Checks for Omar
1. **Send the two store tickets by 3 Dec:** paste the Samsung and LG tickets from `docs/store/payments-questions.md` (Seller Office and Seller Lounge, 1:1 Q&A). Put each answer under its ticket's "Answers" section, or tell the relay.
2. **Jerusalem (decision above):** answer 1, 2 or 3.
3. **70a (no UI):** skim ADR-016 (`docs/adr/ADR-016-licence-trial-token-household.md`), above all §E (offline: locked after the token's life plus `graceDays`) and §G (the hosts). `pnpm sign-config verify` now prints "No licence policy: the lock is off on every TV."
4. **69f2, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (no city needed): "Hijri date" (Off) and "Adjust the Hijri date" (Umm al-Qura). OK on "Hijri date": On. Back twice to the live list: today's Hijri date by the clock; OK on channel 1: the date before the clock on the info bar. "Adjust the Hijri date" RIGHT: "1 day ahead"; LEFT twice: "1 day behind". `?locale=ar-SA`: «التاريخ الهجري». Or `pnpm exec playwright test e2e/hijri.spec.ts --project=chromium`, then `artifacts/screenshots/hijri-*.png`.
5. **69f1, 69e2b, 69e2a, 69e1, 69e1w, 69d, 69c2, 69a–69c1, 68f:** as in RELAY's "Built in" blocks and leg 214's list (unchanged). Or `pnpm exec playwright test e2e/ramadan.spec.ts --project=chromium`; `LABLO_E2E_MEDIA=1 pnpm exec playwright test e2e/prayer-media.spec.ts --project=playback-media`.
6. **Native read (Arabic):** 69f2's 20 strings (the month names «ربيع الآخر», «جمادى الآخرة»; «التاريخ الهجري», «مفعّل»/«متوقف», «تعديل التاريخ الهجري», «متأخر يومًا»/«متقدم يومًا»), 69f1's «الإفطار بعد 2 س 14 د» and «الإمساك بعد 45 د» (is «الإمساك» right when it counts to Fajr, or «الفجر بعد …»?), and the earlier lists in `apps/tv/src/i18n/ar.ts` (`settings.prayer*`, `prayer.*`, `prayerAlert.*`, `hijri.*`, `ramadan.*`).
7. **Earlier "press these keys"** for 68e2 back to 66c: as in leg 205's list (RELAY rows 184–205).
8. **65b:** `pnpm web:r2-config --origin https://lablo.example --out artifacts/r2`; `pnpm build:web`; `pnpm --filter @lablo/web start`: http://localhost:3100/v1/health shows `{"ok":true,"db":"up","blobs":"up","limiter":"up"}`.
9. **On the real TVs:**
   - 69e2b's Pause and Mute and 69d's mute (69g);
   - the countdowns and the Hijri date;
   - the Samsung halves of 66g, 67e, 68g;
   - 68d2–69f2 and the city picker;
   - an HLS archive on the LG; the LG's 2 h soak;
   - on the Samsung: 39s7's inflow rule, step 21's zaps and soak, step 58's Larger text;
   - Audio Guidance (step 86).
10. **The store pack and beta kit:** skim `docs/store/README.md` and `docs/store/beta.md`; the Arabic texts' native read (RELAY rows for 64b through 69f2). **LG's ACG:** the app's manifest lists `settings.query` beside `deviceinfo.query`.
11. **Release:** `pnpm release:check --no-build`.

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
