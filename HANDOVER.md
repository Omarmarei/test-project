# Lablo IPTV: relay leg 279 opening prompt (written by leg 278, 2026-12-03)

You are leg 279 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-277** did every step up to 78w4b1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 278 (this one):**
  - **Split 78w4b2** into **78w4b2a** (the screen, nothing shown) and **78w4b2b** (the switch on in the dev config, end to end).
  - **Built 78w4b2a. PR #313 merged as `aab4311`** (CI 10/10: 8 green, media and relay skipped):
    - Buy's action `phone` ("Buy on your phone"), first, before "I have a voucher". It shows with the offers (`ready`) where `licence.web` holds at the opening and the host has the API's base. OK runs the create run, then reads the household's id.
    - `phone.ts`'s QR screen `licence-phone` over Buy. It shows the QR of `<API base>/buy?h=<id>&lang=<en|ar>` and the typed address `<host>/buy`. It checks at once and every 10 s, 60 checks per showing, then shows "Check again". Close goes back to Buy and the checks go on. When the licence arrives, the screen closes and the page thanks, as for a purchase.
    - licence.js has its own copy of core's QR encoder: core's `./qr` subpath plus the build's `lazyCopies` plugin (`LAZY_COPIES` in `tools/build/src/bundle.ts`). `APP_LAZY` gives `packages/core/src/qr.licence.ts` to licence.js.
  - **Nothing shows yet:** no config turns `web` on.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, by line range only** (it's over 1 MB): grep `78w4b2b` for its line (about 3247-3248). Also read the lines just above it: 78w4b's design (about 3223-3240, with leg 277's note on the dev rule) and 78w4b2a's done line (about 3242-3246, with the test ids).
2. **The dev rule's home:**
   - `config/config.json` and how the dev config is signed (runbook `docs/runbook/config.md`, "The website's QR on the Buy screen");
   - `e2e/config-server.ts`: how the e2e serves a config;
   - `readApiBase` in `apps/tv/src/data/params.ts` (`?api=`).
3. **e2e to copy from:**
   - `e2e/licence-buy.spec.ts`: the Buy screen's e2e, its voucher test near line 211;
   - the Paymentwall wait tests in the same spec;
   - `apps/web/e2e/buy.spec.ts` (78w4a's `?h=` tests: the widget caught by `page.route`, a signed type 0 giving the household's licence).
4. **Memory:** iptv-ui-test-gotchas, iptv-web-backend-gotchas, iptv-text-fit-check, iptv-store-build-test-copy (leg 278's entry), iptv-i18n-on-demand, mutation-script-windows (leg 278's entry).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, then `3a92d06` (the RELAY tick), then `aab4311` (= origin/main, PR #313's merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **78w4b2b, the switch on, end to end:**
   1. **Decide the dev rule's home first** (leg 277's note under 78w4b2). Prefer a home that keeps `config/config.json` production-safe:
      - a test config that the e2e config server signs;
      - or a dev-only query on the desktop app.
      If the rule goes in `config.json` instead, add its removal to step 34's list, beside the dev token key.
   2. **e2e, tests first:**
      - the switch off shows today's Buy screen;
      - the switch on shows `licence-buy-phone`, then the QR screen (`licence-phone`'s `data-link`), in en and ar;
      - the QR's link opened as a phone in `e2e:web`: the `?h=` page, a signed type 0 for the household, the TV unlocking by itself (`licence-phone` gone, the thanks).
   3. **Then:**
      - text-fit en/ar × Larger text for the QR screen and Buy's three buttons;
      - mutation of anything new (hand list first);
      - ADR-016 §C and §E, architecture.md, runbook config.md;
      - if the screen changed on-screen layout, run `verify:engines --self-test` (memory iptv-text-fit-check).
3. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff aab4311..HEAD`.
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 25 s, push, then `gh pr create --body-file`.
   - About 20 s later, confirm all 10 checks.
   - Poll in bounded loops of up to 9 minutes; merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
4. **Afterwards:**
   - 78w5 (e2e of both paths, mutation, ADR-016 amended);
   - 78x1 (its "no ID at all" part is `[needs Omar]`), 78x2, 78x3, 78x4;
   - 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
   - **The Samsung smoke check is due at leg 280** (memory iptv-samsung-tv), only when the TV answers by itself.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `3a92d06` on `aab4311` (= origin/main). **No PR is open**, and the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`, built from `d6cd05c`'s sources (current: only tests and docs changed since);
  - `apps/web/.next` (nothing in apps/web changed since it was built).
- **In `artifacts/`:** `mutate78w4b2a.py` with its `-out/` folder, and the logs `buildtv78w4b2a.log`, `lint78w4b2a.log`, `tc78w4b2a.log`, `unit78w4b2a.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 278:**
  - lint and typecheck (root and every package);
  - `pnpm test` 14,087;
  - `build:tv`: licence.js 60.1 KB of 200 (+9.5 KB); main.js unchanged (Tizen 492.5 of 500, webOS 480.5); the lazy gate passed, so no shared chunk;
  - mutation 50/50, each kill read at its intended check;
  - the rights-names test;
  - CI green; merged.
- **Not verified:**
  - the QR screen has never been drawn in a browser: no e2e and no text-fit yet (78w4b2b);
  - `BuyScreenOn`'s `web` prop and `PhoneScreenOn` (hooks) are covered only by 78w4b2b's e2e.
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (278), saved in memory:**
- **Two lazy files can't import one module:** Rollup makes a shared chunk, and `checkChunks` refuses it. The fix is `LAZY_COPIES` (see iptv-store-build-test-copy). The importer must import the module's own file (a package subpath), not the package's index. A folder `from` that holds both importers shares the copy again.
- **`|` in a `-t` filter inside `cmd /c`:** cmd reads it as a pipe. Every test is skipped, and every mutant "survives" (see mutation-script-windows). Use one plain word, and read the control's test count.
- **The licence tests run in Node with no `document`:** the app's language reaches licence.js through main's household host (`HouseholdHost.lang`), as the remote's does.
- **A new screen in licence.js:** add its id to `licence.ts`'s `screens` and to `apps/tv/src/lazy/licence-file.test.ts`'s pinned list.
- **Mutation hand list first found the gaps again:** a reopen while a check waits for its turn, and a later showing with the code kept. Both are now tests.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script (Omar 2026-12-03). Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd** for later calls: use absolute paths, `git -C` and `pnpm --dir`.
- **main.js (Tizen) has 7.5 KB of headroom:** keep new screens in lazy files.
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
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2: the answers waiting (Paymentwall's seven questions, the website's prices, 78x1's question, and the reversible calls, now including 78w4b2a's QR screen);
- §1: the parallel track;
- §3: counsel.

The store tickets' Q3 ("a licence bought elsewhere") decides where `licence.web` may ever turn on. It stays off everywhere until Omar adds a rule. Where 78w4b2b puts the dev rule is the leg's own call (reversible), not Omar's.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5 (checks 1-21). Nothing new to click yet: the QR screen shows nowhere until 78w4b2b turns the switch on in the dev config.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
