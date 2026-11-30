# Lablo IPTV: relay leg 226 opening prompt (written by leg 225, 2026-12-01)

You are leg 226 of relay run `iptv-20261101-214120`. The product, **Lablo**, is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs. It ships Arabic (RTL) and English, and launches in the GCC and North America.

**Phase 2 is under way.** [docs/PLAN-2.md](docs/PLAN-2.md) (Omar, 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial from each TV's install, then a lock, purchase in the launch build), 14 new features, Samsung 2020 and up, the build at Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it (a built copy is in `D:/Claude Code PlayGround/Lablo-v1/`). RELAY.md's "Phase 2: Omar's decisions" holds his nine decisions; phases 11–19 hold steps 60–86.

## Status
- **Legs 1–224** did steps 1–33, 35–40, 39s1–39s7, 43–45, 48–65, 66a–66f, 67a–67d, 68a–68f, 69a–69h, 70, 71, 72a. Older detail is in `docs/relay-archive.md`: grep it, never read it whole. RELAY.md is about 645 KB: read the top, the "Standard done" block (phase 11), your step, and the last progress rows; grep the rest.
- **Leg 225 (this one): step 72b refined, built and merged** (PR #262 as `5de996e`). The first CI run failed on two of my tests; I fixed them in a second commit, and the second run passed 8/8 (media skipped).
  - **The chip** (main.js, `apps/tv/src/licence/licence-chip.ts`): "12 days left" («تبقّى 12 يومًا») for a trial from day 1, and for a 1-year pass in its last 30 days (`PASS_NOTICE_DAYS`); none for lifetime, locked, exempt or no state yet. Days are the time left rounded up. It counts on the trusted clock: `LicenceView` gained `ahead` = the worker's trusted time minus the TV's clock at the answer. It counts on `Date.now()` at each paint (see the gotchas).
  - **The header's meta slot** (`apps/tv/src/live/header-slot.ts`) holds one thing, in this order: Ramadan's countdown, then the licence chip, then the Hijri date, then the meta line.
  - **Settings' last row "Licence"** (`SETTINGS_ITEMS` ends with `licence`): shown only while `licenceListed` (trial, licensed, locked). The rows are worked out at each opening (`Settings.items` is a getter), and Settings keeps its list's screen (`Settings.list`).
  - **licence.js** (new lazy file, 3.1 KB; `APP_LAZY`: `apps/tv/src/licence/screens/`): the Licence page (`licence-page.ts`, `LicencePage.tsx`, its own `licence.css`): heading by state, the days and end date, "TVs on this licence: N of 5", "Check now" ("Checking…", "Checked just now", "Lablo couldn't check it. Try again later."), "Close". Main's host is `apps/tv/src/lazy/licence-file.ts` (`createLicenceFileHost`, loading screen `licence-loading`); main passes `licence: { view, open }` to the settings and `licence`/`licencePage` to `LiveApp`.
  - **e2e:** `tools/engines/src/licence-stand-in.ts`: `LicenceStandIn` on the e2e config server answers `POST /v1/licence/check` with 503 until a test sets `config.licence.next`. After that it answers a token for the asking TV's `tvIdHash`, signed with the dev licence key, held 7 days (or `holdMs`), or `{status}`. `lockingLicence(trialDays, from, graceDays = 7)` is a config block that locks every TV. `e2e/licence.spec.ts` (en, ar) and the text-fit walk use them. `e2e/settings-rows.ts` has `SETTINGS_SHOWN` (every row but "Licence").
  - **Checks:** tests first. Full `pnpm test`: 11,959 passed. Lint and typecheck pass. `build:tv`: main.js **485.9 of 500 KB on Tizen (+2.4, 97%)**, webOS 470.4, licence.js 3.1, settings.js 186.3, ar.js 65.8. Licence e2e 2/2, text-fit 4/4, parental-settings, backup-api (`e2e:web`). Mutation 65/65 (`artifacts/mutate72b.py`: 57 unit, 8 e2e; every kill was a failing test, and a control run backed the fast e2e kills).
  - No schema change, no migration, nothing in production. **The repo is PRIVATE.**
- **Next: step 72c** (the lock card). Refine it first.

## Read first
1. **RELAY.md:** "Phase 2: Omar's decisions" (decision 1: what stays open after the lock); the "Standard done" block (phase 11) with its "No TV checks for now" line; **step 72** (grep `^- \[ \] 72\. `): its "Refine first against" list, 72a's and 72b's "Refined in leg …" blocks, **72c** and 72d; the last progress rows (legs 224, 225).
2. **ADR-016** §C (the rules, the late switch-on), §E with "Built in step 72a" and "Built in step 72b"; architecture.md "Built in step 72a" and "Built in step 72b".
3. **The code 72c builds on:** `apps/tv/src/licence/licence-schedule.ts` (`view`: `state`, `reason` over/unchecked), `licence/screens/` (licence.js: 72c's lock card goes here, and its Buy / "I already have a licence" buttons lead to 74's and 73's screens), `lazy/licence-file.ts`, `live/LiveApp.tsx` (the screens the lock must cover: live, guide, movies, series, search, home, the player; the gate's pattern in `apps/tv/src/gate/` and `main.tsx`'s `gate`/`GateApp`, which covers every screen from a root of its own), `settings-state.ts` (Settings, Check the connection, Send a report, Help, Backup, About and Licence stay open), telemetry's funnel (`createFunnel`, step 63's steps: grep `funnel(` in main.tsx and `FUNNEL_STEPS` in `@lablo/protocol`).
4. **Memory:** iptv-ui-test-gotchas (leg 225: the minute clock's lag, a stale time prop, `SETTINGS_SHOWN`), iptv-store-build-test-copy (leg 225: a lazy file's quiet phase paints the screen under it; licence.js), iptv-tv-bundle-polyfills (**main.js 485.9, 97%**: the pairing screen as a lazy file, 10.7 KB, is the known lever), iptv-text-fit-check, iptv-i18n-on-demand, write-tool-raw-unicode-escapes, use-write-tool-for-doc-batches, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt, bg-watcher-memory-reap.

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` is clean; `git -C "<wt>" log --oneline -3` shows this handover's commit, then `7f70c5a` (RELAY tick 72b), then `5de996e` (PR #262's merge). `origin/main` = `5de996e`; `origin/relay/iptv-20261101-214120` = `f760781` (an ancestor), so the next push fast-forwards. `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
2. **No TVs** (option C): don't run `ares-device`.
3. **Step 72c: refine against the code first** (standard done) and write what changes into RELAY 72c. Points to settle:
   - **Where the lock card lives:** in licence.js (PLAN-2: "the lock, purchase and Licence screens"), loaded when `licence.view` turns `locked`. Decide whether it is a gate-like root over the locked screens or a screen on the live navigator, and how the open screens (Settings' rows, Check the connection, Send a report, Help, Backup, About, Licence) stay reachable while the rest is covered. Decision 1 lists them.
   - **What it says:** `over` vs `unchecked` (the unchecked card says Lablo couldn't check, and offers "Check now"); Buy and "I already have a licence" lead to screens that 74a and 73b build (in 72c, say what they open meanwhile).
   - **The player and previews stop under the lock** (as the gate's `stopped` does): the player, the live list's preview, catch-up, and a resumed channel at start.
   - **"The config's rule applies per store and country. A late switch-on gives 6 weeks from that day":** the worker and server already do this (ADR-016 §C/§D). Check with an e2e via `lockingLicence(days, from)` and the stand-in.
   - **Step 63's funnel steps** for the trial and the lock (telemetry never carries `tvId`, the secret or a household).
   - **main.js budget (485.9 of 500):** put the card's code and words in licence.js where possible; main keeps only the trigger. If it doesn't fit, move the pairing screen to a lazy file first (measure with `build:tv`).
   - **e2e in en and ar:** the stand-in's `{state: 'locked'}` (reason `over`) and a stale token with `graceDays` 0 (`holdMs` small, then 503 → `unchecked`); text-fit for the card at both sizes; a "press these keys" list.
4. **Build:** tests first, then local checks (`pnpm test`, lint, typecheck, `build:tv` sizes, the e2e specs it touches **plus a grep of e2e/ for assumptions it changes** (see the gotchas), text-fit, mutation with the hand list written first).
5. **CI and merge** (memory iptv-repo-public-lablo, gh-pr-checks-watch-race): secrets scan of `5de996e..HEAD`; make the repo public, wait ~30 s, push, `gh pr create`; wait ~25 s, one background watcher. Green → `gh pr merge N --merge`, then private at once. Red → private first, read the log; a known flake → rerun (public again); a real failure → fix. Then `git fetch`, `git merge --ff-only origin/main`, tick 72c, add the row, commit.

## Git state to expect
- **The worktree:** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`: this handover's commit, on `7f70c5a`, on `5de996e` (= origin/main). Both are unpushed; they go up with the next push.
- **The main checkout** (`D:/Claude Code PlayGround/IPTV`) is far behind and untouched.
- **Nothing in production.** The local dev database (Docker `lablo-web-postgres-1`, `lablo`) is at `20261130124522_licence_tables`; `lablo_e2e` holds the e2e rows.
- **The relay run:** session 225 of cap 400.
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/.next` (leg 224's build; apps/web unchanged since), `apps/web/src/generated/prisma`, `dist/` (leg 225's `build:tv`), `.cache/*`. In `artifacts/`: leg 225's `mutate72b.py` (65 mutants; it imports `mutate63a.py`'s runner), `mutate72b-unit.log`, `mutate72b-e2e.log`, `test72b.log`, `lint72b.log`, `typecheck72b.log`, `buildtv72b.log`, `e2e72b-licence.log`, `e2e72b-textfit.log`, `e2eweb72b.log`, `ci72b-failed.log`; screenshots `artifacts/screenshots/licence-{en,ar}-{chip,page,pass}.png` and `text-fit/*-live-licence.png`, `*-settings-licence*.png`.
- **Docker:** `lablo-web-postgres-1` is up; nothing else is running.

## Verified vs not
- **Verified (leg 225):** CI on PR #262 (second run); locally the full unit suite, lint, typecheck, `build:tv`, `e2e/licence.spec.ts`, text-fit 4/4, parental-settings, backup-api (`e2e:web`), mutation 65/65; the screenshots of the chip and the page in en and ar.
- **Not verified:** the full `pnpm e2e` locally (CI ran it); the chip and the page on a TV or the Chromium 68 harness walk (licence.js isn't in the walk yet); a real server's locking policy end to end (72d adds one for its tests); the native read of the new Arabic strings.
- **Earlier legs' lists still stand:** Paymentwall's real pingbacks and Samsung's open questions (71c1/71c2); the 503s and `browser`/`fake` refusals on Vercel; 69h and the Samsung halves of 66g, 67e, 68g and 69g on a TV; the LG soaks; the webOS `settings.query` group; prayer times against an authority's table; Ramadan 1448's dates; the native reads; the CLI against a real Neon database; the licence worker on a real TV.
- **Migrations and deploys:** none.

## Gotchas and lessons (still true)
**This leg:**
- **`live.clock` is the last minute tick:** it lags real time by up to a minute. A count of days rounded up on it read 13 on day 1 of a 12-day trial. Count on `Date.now()` at paint; the tick still triggers the repaint.
- **A time passed as a prop from a parent's earlier render goes stale:** the page's own signal repaints keep the old prop, so a pass ending in exactly 3 days read 4. Read `Date.now()` in the component that repaints.
- **A lazy file's loading screen paints the screen under it in its quiet phase**, while the navigator's top is the loading screen. A view that takes its zone from `binding.nav.top` throws `screen <id>-loading: no zone items`. Keep the screen's own object (`Settings.list`, as the prayer page does).
- **The header's meta slot in Arabic with Larger text is about 290 px**, and narrower when the clock reads wider ("3:07 ص"). «تبقّى من الترخيص 3 أيام» overflowed it by 13 px.
- **A conditional Settings row goes last**, so no other row's index moves. E2e specs that count the rows use `SETTINGS_SHOWN`; a locking config adds "Licence".
- **Changing a shape the test hook returns** (`LabloLicenceView` gained `ahead`) broke an exact `toEqual` in `backup-api.spec.ts`, which runs only under `e2e:web`. A spec that counted `SETTINGS_ROWS` broke too. Before the PR, grep all of `e2e/` (including the `e2e:web` specs) for what you changed.
- **The e2e config server's licence stand-in:** set `config.licence.next` and reset it to `null` after. The TV keeps a token it got (kv), and a cached config's licence block, across starts without `?api=`.

**Legs 217–224, still true:** pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests; `config/config.json` is `JSON.stringify(doc, null, 2) + "\n"`; `parseArgs` refuses `--opt -value`; canonical `bytes32`/`bytes16` test ids; `vitest -c vitest.web.config.ts` runs only `*.web.test.ts`; a root `package.json` change runs all 9 CI jobs; `requiredEnv` for a store's env; `timingSafeEqual` on equal byte lengths; mutation logs are Python reprs (`ast.literal_eval`); `${date}::timestamp(3)` in raw SQL; `COLLATE "C"`; a new settings screen joins `SETTINGS_SCREENS`; `backup-api.spec.ts` runs only under `pnpm e2e:web`.

**Older, still true:** Write/Edit/Bash decode backslash-u escapes and `\0` (build such characters with `String.fromCharCode` or `chr(92)` in a script written with the Write tool); patch scripts via the Write tool; use `’` in single-quoted TS test names; Arabic catalog strings have no Latin letters; no team, league or broadcaster names; run vitest from the repo root; main-safe code at Chromium 68 (no `JSON.stringify`, `Uint8Array` values, `flat`, `Object.fromEntries`, `at`, `replaceAll`, `matchAll`, `allSettled` or `hasOwn`, and no CSS `min()`/`max()` in main.js; probe new TV files for core-js injections); the mutation runner: `check` first, no source edits or other tests until `DONE`.

**CI and GitHub:** the repo is PRIVATE except during CI: make it public before a push to an open PR, a rerun or a PR create, and wait ~30 s; make it private right after, and wait ~20 s before the next git call. Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, text-fit's resumed-player Back.

**The shell on this PC:** heavy work one at a time, `--workers=2` for e2e; before every pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`; Docker paths need `MSYS_NO_PATHCONV=1`; Python with `newline=""` and `python -X utf8`; no `jq` (use `gh --jq`); wait with `read -t N < /dev/zero`.

## Working rules
- Never call EnterWorktree; use `git -C "<wt>"` and absolute paths.
- Commits: scoped `git add`, check `git diff --cached --name-only`, then `git commit -F -` with the session's attribution lines; never a bare `git stash`.
- Keep the repo publish-safe: no secrets, TV binaries, certificates, addresses or personal data; env names only; made-up test secrets.
- IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red; a red from the CI environment is a needs-you.
- Production: nothing before step 34. Each deploy, production migration, store submission, bucket setting and production data write (including `pnpm licence … --yes` against production) needs Omar's one-word OK. A local dev migration is test-only.
- CLAUDE.md edits need Omar's direct word. TVs: none until the build-out steps are done (option C).

## Open decisions and gates
- **Leg 225's calls (72b; reversible until step 34; RELAY 72b's "Refined in leg 225"):**
  - the chip in the meta slot after Ramadan's countdown and before the Hijri date (during a trial the Hijri date shows only in the info bar);
  - one wording for the trial and the pass ("12 days left"), because Arabic with Larger text has no room for "Trial:";
  - a pass's countdown in its last 30 days;
  - "Licence" as the last Settings row, shown only where a rule locks the TV or it has a licence (none where the lock is off);
  - "Check now" on the page.
- **Leg 224's calls (72a):** the licence key (the device ID's master after "Allow", else a random seed the backup never carries); the clock's floor; a stale token locks where the rule locks; the first check after the live screen; the dev config's block.
- **For Omar (not blocking):**
  - **The never-online TV:** a TV that never reaches our server never gets a config, so no rule locks it. 1. leave it (today); 2. lock (`unchecked`) after `trialDays` with no config ever.
  - **Jerusalem in the city list:** 1. leave it out (today); 2. «القدس» under Palestine; 3. under Israel.
- **Earlier calls:** leg 223's (71d), 222's (71c2), 221's (71c1), 220's (69h), 218–219's.
- **For 75a:** Paymentwall's required `email` against decision 7; `uid` "Alphanumeric".
- **The store tickets** (`docs/store/payments-questions.md`): their answers can change steps 72–76.
- **Bookkeeping left as found:** RELAY's parent lines 69c and 69e are unticked though their sub-steps are done; step 69 is open for 69g.
- **main.js at 97%:** the pairing screen as a lazy file (10.7 KB) is the next lever.
- **Later fixes without a step:** a reference check on the connection page (step 34); AVPlay's `UNKNOWN_ERROR_EVENT_FROM_PLAYER` mapping; back-to-back outages (Samsung); the extras test's real timers; text-fit's XX:59 trap; the LG's 9 s buffering on live `.ts` and its one page restart.

## Checks for Omar
1. **Send the two store tickets by 3 Dec** (paste from `docs/store/payments-questions.md`). Consider adding to Samsung's: "May we choose the DPI item ids (LABLO_PASS_1Y, LABLO_LIFETIME)?", and to the LG ticket the Paymentwall `email` and `uid` questions. **The Samsung Partner application was due 1 Dec (today).**
2. **72b, press these keys** (the dev app with a locking config; the dev config's own block has no rule, so the chip and the row need one, as in `e2e/licence.spec.ts`; simplest: run `pnpm exec playwright test e2e/licence.spec.ts --headed`). By hand on a locking config: the live header shows "12 days left" where "All channels · N channels" was; Settings: the last row is "Licence"; OK opens the page ("Free trial", the days and date, "Check now", "Close"); OK on "Check now": "Checking…", then a line; RIGHT (LEFT in Arabic) and OK on "Close": back on the row. `?locale=ar-SA` for Arabic. The screenshots are in `artifacts/screenshots/licence-*.png`.
3. **The never-online TV:** answer 1 or 2. **Jerusalem:** answer 1, 2 or 3.
4. **72a (no UI):** ADR-016 §A "Decided in step 72a" and §E "Built in step 72a".
5. **71d / 71c2 / 71c1 (no UI):** `docs/runbooks/licence.md`; web.md "Paymentwall's pingback" and "The licence routes", "By hand".
6. **69h, press these keys** (`pnpm dev`, a source added): Settings › "Prayer times" (row 7), as in leg 224's list.
7. **Native read (Arabic):** 72b's chip «تبقّى 12 يومًا» and the page's 17 strings (`licence.*`, `settings.licence*` in `apps/tv/src/i18n/ar.ts`); 69h's 14 strings, 69f2's 20, «الإفطار بعد …» / «الإمساك بعد …», the alert cards, earlier lists.
8. **The LG (leg 219):** `docs/spikes/results.md` "From the LG TV (2026-11-30, leg 219)".
9. **On the real TVs after the build-out (option C):** the Samsung halves of 66g, 67e, 68g and 69g; 68d2–69h and the city picker on the Samsung; the LG's 2 h soak; 69h on the LG; Audio Guidance (step 86); the licence worker, the chip and licence.js on both TVs.
10. **The store pack and beta kit:** `docs/store/README.md`, `docs/store/beta.md`. **Release:** `pnpm release:check --no-build`.

## Carry-forward reminders for Omar (repeat in each handover until he confirms)
- **Secrets: rotate the lionz IPTV provider password** (pasted 2026-11-25; never in the repo).
- **The phase 2 checklist** (RELAY "Omar's parallel track"; PLAN-2 §8):
  - the Samsung Partner application by 1 Dec (today);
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
  - the privacy text must name: funnel telemetry, the chosen city, and the licence's per-TV id (from the device ID after "Allow", else a random id) and its consent wording;
  - ADR-016's licence data, kept with no end date; the speed test's 25 MB; the adhan-js notice if its data ships; the GeoNames credit.
- **GitHub billing:** keep the payment method valid.
- **Settings:** prune `D:\Claude Code PlayGround\IPTV\.claude\settings.local.json` when the relay ends, if he wants it tighter.
- **Seventy-nine CLAUDE.md gaps wait for his word:**
  - 1–28: `git show d05d5fd:HANDOVER.md`; 29–47: `5fffb27`; 48–54: `081c1ee`; 55: `e85772d`; 56: `6235456`; 57: `b54b260`;
  - 58–74: leg 219's handover (`git show a55c0c7:HANDOVER.md`);
  - 75 (leg 220), 76 (221), 77 (222), 78 (223): as in `git show a0867b9:HANDOVER.md`;
  - 79 (leg 224): pin timeouts, caps, intervals and storage keys by value in tests; a new `ConfigPolicy` field reaches every literal policy in tests.
  - **Candidate 80 (leg 225):** before a PR, grep all of `e2e/` (including the `e2e:web` specs) for what the change touches (a test-hook shape, a row count), because a full local `pnpm e2e` isn't run.
