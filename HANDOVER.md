# Lablo IPTV: relay leg 278 opening prompt (written by leg 277, 2026-12-03)

You are leg 278 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-276** did every step up to 78w3b and half of 78w4a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 277 (this one):**
  - **Finished 78w4a** (the website's half of the TV's QR): page mutation 8/8 (31/31 in all), the docs. **PR #311 merged as `d13fdf7`.**
  - **Split 78w4b** into **78w4b1** (the switch, nothing shown) and **78w4b2** (the QR screen).
  - **Built 78w4b1. PR #312 merged as `13c66fc`** (CI 10/10, the full run):
    - the signed config's optional `licence.web` rules `{id, match, on}` (the first match decides, none = off);
    - sign-config checks both rule lists the same way (`ruleListProblems`); `verify` prints "The website's QR: …";
    - the TV's `PolicyLicence.web`, the licence schedule's `web` signal (left out of `policyKey`), and the optional `LicenceSource.web`.
  - **Found:** `config/config.json` is the file step 34 signs with the production key. A match-all dev rule there would ship the QR everywhere, so 78w4b2 must choose a production-safe home for its dev rule (RELAY line 3238).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, by line range only** (it's over 1 MB):
   - lines 3201-3211: 78w4's design ("Refined in leg 276");
   - lines 3223-3240: 78w4b's whole-step lines, 78w4b1 (done), and 78w4b2 with leg 277's two notes.
2. **The code 78w4b2 changes:**
   - `apps/tv/src/licence/screens/buy.ts` (399 lines): `buyActions` (lines 60-90), the create run, `awaitLicence`, `confirm`, `paidArrived`, `createBuy`'s options (line 101);
   - `BuyScreens.tsx` (277 lines);
   - `LinkScreen.tsx` lines 1-70 (how it uses `QrCode`), and `apps/tv/src/pairing/PairPage.tsx` line 40 (`QrCode`);
   - `packages/core/src/qr.ts` line 471 (`encodeQr`);
   - `tools/build/src/lazy-files.test.ts`'s `only` lists (`qr.ts` belongs to remote.js today);
   - `licence-page.ts` line 258 (`createBuy` gets `licence`, which is main's `LicenceSchedule`; `options.licence.web?.value` is the switch).
3. **Memory:** iptv-tv-bundle-polyfills, iptv-store-build-test-copy, iptv-i18n-on-demand (licence.js's English lives in `en-licence.ts`), iptv-text-fit-check, iptv-ui-test-gotchas, iptv-pairing-test-gotchas, mutation-script-windows, iptv-data-layer-test-gotchas (leg 277's entry).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `82c52b9` (the RELAY ticks), then `13c66fc` (= origin/main).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **78w4b2, the QR screen** (RELAY lines 3237-3240 and the design at 3201-3211, 3224-3227):
   1. **First decide the dev rule's home** (RELAY line 3238). Prefer one that keeps `config/config.json` production-safe: a test config the e2e signs, or a dev query. If it goes in `config.json`, add its removal to step 34's list beside the dev token key.
   2. **Tests first:**
      - units in `buy.test.ts`: the action only where `web` holds; the create run; checks every 10 s for 10 minutes; arrival through `paidArrived`; Close keeping the wait;
      - VNode tests of the screen: the QR's link, never mirrored, the words in en and ar;
      - e2e: off shows today's Buy screen, on shows the QR; the QR's link opened as a phone in `e2e:web`.
   3. **Then:** the screen in licence.js, text-fit en/ar × Larger text, the lazy budget (licence.js is 50.6 KB of 200), mutation with the hand list written first, then ADR-016 §C and §E and architecture.md.
   4. **Split it if it won't fit one leg** (the RELAY line says so): for example, the screen and its units first, then the e2e and mutation.
3. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff 13c66fc..HEAD`. In a grep bracket, put `-` last.
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 25 s, push, then `gh pr create --body-file`.
   - About 20 s later, confirm all 10 checks. A TV-side PR runs everything (about 25 minutes); a web-only one finishes sooner.
   - Poll in bounded loops of up to 9 minutes; merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
4. **Afterwards:**
   - 78w5 (e2e of both paths, mutation, ADR-016 amended);
   - 78x1 (its "no ID at all" part is `[needs Omar]`), 78x2, 78x3, 78x4;
   - 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
   - **The Samsung smoke check is due at leg 280.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `82c52b9` on `13c66fc` (= origin/main: PR #312's merge, on `d13fdf7`, PR #311's). **No PR is open**, and the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`, built from `aed3547`'s sources (current);
  - `apps/web/.next`, built clean after the page mutants (current: nothing in apps/web changed since).
- **In `artifacts/`:** `mutate78w4a.py` and `mutate78w4b1.py` with their `-out/` folders, and the logs `*78w4a*.log`, `lint78w4b1.log`, `unit78w4b1.log`, `tc78w4b1.log`, `buildtv78w4b1.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 277:**
  - 78w4a: page mutation 8/8, each kill read at its intended `buy.spec.ts` check; CI 10/10; merged.
  - 78w4b1: lint, typecheck (root and every package), `pnpm test` 14,048, `build:tv` (main.js Tizen 492.5 KB of 500, +0.1 KB against a base build, no new polyfill), mutation 18/18 with each kill read, the rights-names test, CI 10/10 (the full run: engines chrome68, media, relay, e2e); merged.
- **Not verified:** nothing pending from these two steps. 78w4b1 changes nothing visible, so no text-fit and no TV check.
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (277), saved in memory (iptv-data-layer-test-gotchas):**
- **A new required `PolicyLicence` field** breaks five test literals, and only typecheck finds them (root `tsc` first, then `pnpm -r`): `licence-schedule.test.ts`, `test/licence-worker-bundle.test.ts`, `licence-service.test.ts`, `licence-state.test.ts` and config-policy's own.
- **The licence worker's `isPolicy` check is loose,** so a field only main reads can ride along. Keep it out of `policyKey`.
- **`config/config.json` is production-signed at step 34:** don't leave a dev-only rule there unnoticed.
- **main.js (Tizen) has 7.5 KB of headroom** (492.5 of 500). Keep the QR screen and its `encodeQr` copy in licence.js. To measure a change, copy its main-side files aside, `git checkout HEAD -- <them>`, `build:tv`, then copy them back (never a stash).
- **The shared protocol samples fail as one test** ("all pass in Node"). Read which sample names a mutant broke in its output (`"name": "protocol:…"`).
- **Writing the mutation hand list first found a gap again:** nothing checked that a lock rule never stands in for `web` when no `web` rule matches. The assertion was added, and `cp/web-falls-to-lock` was then killed.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script (Omar 2026-12-03). Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd** for later calls: use absolute paths, `git -C` and `pnpm --dir`.
- **Page mutants:** `build:web` plus one e2e test by `file:line`, about 35 s each; rebuild clean afterwards.
- **Web server:**
  - `next start`'s `request.url` says `localhost`: use `pageOrigin`.
  - A whole local `e2e:web` at 8 workers fails the relay specs; rerun them with `--workers=2` after a 60 s pause.
- **An `expect.poll` on a lazy file's real import needs `{ timeout }`.** Rerun a failing file alone before calling a full-suite failure real.
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, artifact-upload ECONNRESET, the media job's installs.
  - No suite after 2-3 minutes: check githubstatus, then reopen once.
  - A `gh` poll can die on a TLS timeout: don't read an empty count as done.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`.
  - Python needs `newline=""` and `-X utf8`.
  - No `jq`, `rev` or `grep -P`.
  - Never a bare `git stash`.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, commit with the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (only TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - **Never call Paymentwall's API with keys**, its test keys included.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:**
  - Only the Samsung smoke check every 5th leg (next: 280), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md): §2, the answers waiting (Paymentwall's seven questions, the website's prices, 78x1's question, the reversible calls, now with 78w4b1's switch); §1, the parallel track; §3, counsel.

The store tickets' Q3 ("a licence bought elsewhere") decides where `licence.web` may ever turn on. It stays off everywhere until Omar adds a rule. 78w4b2's choice of where the dev rule lives is the leg's own call (reversible), not his.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5 (checks 1-21). Nothing new to click: 78w4b1 changes nothing on screen. The QR screen to look at comes with 78w4b2.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
