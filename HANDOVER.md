# Lablo IPTV: relay leg 280 opening prompt (written by leg 279, 2026-12-03)

You are leg 280 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-278** did every step up to 78w4b2a. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 279 (this one): 78w4b2b done. PR #314 merged as `78f8f2a`** (CI 10/10: 9 green, relay skipped). No product code changed.
  - **The dev rule's home (the leg's own call, reversible): the tests' own signed configs.** `webEveryTv(on)` in `tools/engines/src/licence-stand-in.ts` is one match-all `licence.web` rule, spread beside `lockingLicence` and served dev-signed by the e2e config server (`pnpm e2e`) and the API front (`e2e:web`). The committed `config/config.json` keeps no `web` list, so step 34's list gains nothing, and the desktop app on the committed config shows no QR.
  - **`e2e/licence-phone.spec.ts`** (`pnpm e2e`, 3 tests): the switch on in en and ar (Buy's buttons, the QR screen's `data-link`, the typed address, Close keeping the checks, a second showing, the stand-in's licence closing the screen by itself, the code, the thanks); a rule that says off.
  - **`e2e/licence-phone-api.spec.ts`** (`e2e:web`'s `tv` project, front block `10.243`): the QR's link opened in a Pixel 7 context against the real API, Paymentwall's signed type 0 for the household, the TV unlocking by itself (en lifetime, ar pass).
  - **Text-fit:** the walk's config turns `web` on; it looks at `licence-phone` and `licence-phone-late` (en/ar × both sizes).
  - **Mutation** `artifacts/mutate78w4b2b.py`: 8/8 on the wiring only the e2e reaches.
  - **Docs:** ADR-016 §C and §E, architecture.md "Built in step 78w4b2b", runbook config.md, omar-checklist §2 and check 22.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, by line range only** (it's over 1 MB): grep `78w5` (about line 3252). Its parent 78w and the done lines above it: 78w2 (about 3133), 78w3 (about 3154), 78w3c (about 3167), 78w3b (about 3197), 78w4a (about 3210), 78w4b2b (about 3247-3251). Read only what 78w5 needs.
2. **What already tests the two paths** (audit these before writing anything):
   - the code path: `apps/web/e2e/buy.spec.ts` (78w3/78w3c: the page, the order, the pingback, the code; a scripted TV redeems it over the API with `redeem()`, about line 126); `e2e/licence-voucher-api.spec.ts` (the TV's own voucher screen against the real API);
   - the QR path: `e2e/licence-phone-api.spec.ts` (this leg) and `buy.spec.ts`'s `?h=` tests (about lines 431-583).
3. **ADR-016**: grep `Built in step 78w` in `docs/adr/ADR-016-licence-trial-token-household.md` (§C, §E, §F).
4. **Memory:** iptv-ui-test-gotchas (its "Leg 279" entry at the end), iptv-web-backend-gotchas, mutation-script-windows, iptv-samsung-tv.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, then `b980546` (the RELAY row), then `78f8f2a` (= origin/main, PR #314's merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **The Samsung smoke check is due this leg (280)** (memory iptv-samsung-tv, iptv-tv-autonomous-muted): only when the TV answers by itself; never ask Omar to act at it; mute Lablo after launch. If it doesn't answer, note that and move on.
3. **78w5, "Tests and the ADR: e2e of both paths, mutation, ADR-016 amended". Audit first; it may be small.**
   - The QR path is covered end to end (this leg). The code path has the page plus a *scripted* TV redeeming over the API.
   - The likely gap: a real TV app redeeming a code bought on `/buy` in `e2e:web`: the page's order, the pingback, the code read from the page, typed into "I have a voucher" on the TV through the front, the TV licensed. Check `licence-voucher-api.spec.ts` first: it may need only a website-bought code in place of a made-up voucher.
   - Then mutation of anything new (hand list first), and ADR-016 amended: one short "the website sale, both paths, as built and tested" summary (§F or Consequences), not a rewrite.
   - If the audit finds nothing left beyond the ADR line, tick it with a note and start 78x1.
4. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff 78f8f2a..HEAD`.
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 25 s, push, then `gh pr create --body-file`.
   - About 20 s later, confirm all 10 checks.
   - Poll in bounded loops of up to 9 minutes; merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
5. **Afterwards:**
   - 78x1 (its "no ID at all" part is `[needs Omar]`), 78x2, 78x3, 78x4;
   - 78y1-78y3. **78y3 must merge before step 34's relay deploy.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `b980546` on `78f8f2a` (= origin/main). **No PR is open**, and the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`, built from `d6cd05c`'s sources (still current: only tests and docs changed since);
  - `apps/web/.next` (nothing in apps/web changed since it was built).
- **In `artifacts/`:** `mutate78w4b2b.py` (reuses `mutate78w4b2a.py`'s runner) with its `-out/` folder and log; the logs `e2e78w4b2b-phone.log`, `e2e78w4b2b-textfit.log`, `e2eweb78w4b2b.log`, `lint78w4b2b.log`, `tc78w4b2b.log`, `unit78w4b2b.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 279:**
  - lint and typecheck (root and every package);
  - `pnpm test` 14,088;
  - the rights-names test;
  - locally: `e2e/licence-phone.spec.ts` 3/3, the text-fit walk 4/4, `e2e/licence-phone-api.spec.ts` 2/2;
  - mutation 8/8, each kill read at its intended check (spec lines 121, 139, 201);
  - CI green; merged.
- **Not run:** `build:tv` (no product code changed; dist is current) and `verify:engines --self-test` (no CSS or layout changed).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (279), saved in memory (iptv-ui-test-gotchas, "Leg 279"):**
- **A switch the committed config must not carry:** give it to the tests' signed configs (`config.serve(devSignedAnswer(doc(...)))` in `pnpm e2e`, `front.serve(...)` in `e2e:web`).
- **A new `-api` spec goes in two lists:** `playwright.web.config.ts`'s `tv` testMatch and `playwright.config.ts`'s `chromium` testIgnore. **The next front block is `10.242.x.y`** (10.243-10.254 taken).
- **A phone in the `tv` project:** `browser.newContext({ ...devices['Pixel 7'] })`, then `goto` the TV's `data-link`; the front passes the Next page and its order route through. Close the context in a `finally`.
- **Each "Buy on your phone" showing posts the household route again** (same household): expect `[200, 200]` after a second OK.
- **After the create run, Buy's zones are redrawn:** UP from the buttons meets offer 0.
- **A pass's licence page still has "Buy a licence"** where lifetime has Close: leave with BACK.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script (Omar 2026-12-03). Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd** for later calls: use absolute paths, `git -C` and `pnpm --dir`.
- **main.js (Tizen) has 7.5 KB of headroom:** keep new screens in lazy files.
- **Two lazy files can't import one module** (a shared chunk): `LAZY_COPIES` (memory iptv-store-build-test-copy).
- **`|` in a vitest `-t` filter inside `cmd /c`** skips every test: use one plain word.
- **Page mutants:** `build:web` plus one e2e test by `file:line`, about 35 s each; rebuild clean afterwards.
- **Web server:**
  - `next start`'s `request.url` says `localhost`: use `pageOrigin`.
  - A whole local `e2e:web` at 8 workers fails the relay specs; rerun them with `--workers=2` after a 60 s pause.
- **An `expect.poll` on a lazy file's real import needs `{ timeout }`.** Rerun a failing file alone before calling a full-suite failure real.
- **The text-fit walk fails at XX:59** (its guide step's reminder alert): rerun after the hour.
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
  - Only the Samsung smoke check every 5th leg (this one, 280), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2: the answers waiting (Paymentwall's seven questions, the website's prices, 78x1's question, and the reversible calls, including 78w4b2a's QR screen);
- §1: the parallel track;
- §3: counsel.

The store tickets' Q3 ("a licence bought elsewhere") decides where `licence.web` may ever turn on in the committed config. It stays off there until Omar adds a rule.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. New: **check 22**, "Buy on your phone" (the `licence-phone-*.png` shots, or `pnpm exec playwright test e2e/licence-phone.spec.ts --headed --workers=1`; a native read of the Arabic lines).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
