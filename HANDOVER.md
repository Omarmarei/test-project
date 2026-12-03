# Lablo IPTV: relay leg 281 opening prompt (written by leg 280, 2026-12-03)

You are leg 281 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-279** did every step up to 78w4b2b. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 280 (this one): 78w5 done, so all of 78w (the website sale) is ticked. PR #315 merged as `1529d5a`** (CI 10/10: 8 green, engines and relay skipped). No product code changed.
  - **The audit:** the QR path was covered whole by 78w4b2b. The code path had the page with a scripted TV redeeming over the API, never a real TV taking a code a phone bought.
  - **Added `e2e/licence-website-api.spec.ts`** (`e2e:web`'s `tv` project, front block `10.242`; en lifetime at the default prices, ar pass from Saudi Arabia in SAR):
    - a Pixel 7 buys on `/buy`, and the test sends the signed type 0 for the order;
    - the page's code is typed on the TV as shown, the TV is licensed by the real redeem (its own licence, `voucherHash` = the order's `codeHash`);
    - then the order's type 2: the licence is refunded, the page says `refunded`, and the TV's next check gives `exempt`.
  - **Mutation** `artifacts/mutate78w5.py`: 3/3, each killed at its intended check; both controls survived.
  - **Docs:** ADR-016 §F "The website sale, both paths, as built and tested" and the Consequences refunds line; architecture.md "Built in step 78w5"; RELAY ticks 78w5 and its finished parents (78w, 78w4, 78w4b, 78w4b2).
  - **The Samsung smoke (due every 5th leg) was skipped:** the PC is on home Wi-Fi (192.168.1.x), and the TV doesn't answer at 10.50.231.x. The next one is due in leg 285.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, by line range only** (it's over 1 MB):
   - **Your step, 78x1:** about lines 3256-3260. 78x2 is at 3261-3263.
   - **Decision 11:** lines 51-53.
   - **The 78y block** (3264 on) only if you reach it.
2. **The code 78x1 touches:**
   - `packages/data/src/licence-service.ts`: `LicenceSource` at line 103, the record read at 347, the seed made at 644.
   - `apps/tv/src/licence/licence-schedule.ts`.
   - The backup-consent screen ("Use this TV's ID for your backup?"): its words are `onboarding.consentTitle` (about line 149 of `apps/tv/src/i18n/en.ts`) and `onboarding.notNow` (about 171). Grep those keys for the screen.
   - The server's check and trial (`apps/web/src/server/licence.ts`: grep `Trial`, `firstSeen`, `lockFrom`).
3. **ADR-016:** §A (who a TV is) and §E (on the TV). Grep `### A.` and `### E.` in `docs/adr/ADR-016-licence-trial-token-household.md`.
4. **Memory:** iptv-data-layer-test-gotchas, iptv-web-backend-gotchas, iptv-ui-test-gotchas (its "Leg 280" entry at the end), mutation-script-windows.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, then `4e29fb2` (the RELAY row), then `1529d5a` (= origin/main, PR #315's merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **78x1, "No free trial on Not now". Refine first, in RELAY under the step, then build:**
   - **The refinement must decide:**
     - how the server learns that a TV's identity is the seed: the check request carries it, or the TV decides locally. A modified client can lie either way: say which you chose and why;
     - what happens when such a TV later allows the ID in Settings;
     - how a reinstall stops giving a new trial (that is the loophole).
   - **`[needs Omar]` part:** a TV whose platform gives no ID at all (not the user's choice). Its question is already in omar-checklist §2 ("Step 78x1's question"). Build only the "Not now" part, and keep a no-ID platform as it is today until Omar answers. Don't end the leg as needs-you for it.
   - **The consent screen** says that refusing means no free trial, in en and ar. Counsel words it, and it's on the counsel list: mark the words as a draft.
   - **Tests first:** Postgres tests if the server changes; data-layer units; the TV's e2e en/ar; text-fit if a screen's words change. Then mutation (hand list first), and ADR-016 §A and §E amended.
   - It may need two legs. Split it in RELAY if the refinement shows that, and make a mid-step stop by the rules.
3. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff 1529d5a..HEAD`.
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 25 s, push, then `gh pr create --body-file`.
   - About 20 s later, confirm all 10 checks.
   - Poll in bounded loops of up to 9 minutes; merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
4. **Afterwards:**
   - 78x2;
   - then the 78y block: 78x3, 78x4, 78y1, 78y2, 78y3. **78y3 must merge before step 34's relay deploy.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `4e29fb2` on `1529d5a` (= origin/main). **No PR is open**, and the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). `lablo_e2e` is remade by each `e2e:web` run. **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`;
  - `dist/`, built from `d6cd05c`'s sources (still current: only tests and docs changed since);
  - `apps/web/.next`, rebuilt clean this leg after the mutants.
- **In `artifacts/`:**
  - `mutate78w5.py` (standalone: server mutants run `pnpm build:web && playwright` per mutant) with its `-out/` folder and the logs `mutate78w5-tv.log` and `mutate78w5-server.log`;
  - `e2eweb78w5.log`, `lint78w5.log`, `unit78w5.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 280:**
  - lint and the root typecheck;
  - `pnpm test` 14,088;
  - the rights-names test;
  - locally, `e2e/licence-website-api.spec.ts` 2/2;
  - mutation 3/3, each kill read at its intended check (spec lines 237, 240, 258);
  - CI green; merged.
- **Not run:** `build:tv` (no product code changed; dist is current), `verify:engines --self-test` (no CSS or layout), and the packages' own typecheck (no package changed).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (280), saved in memory (iptv-ui-test-gotchas, "Leg 280"):**
- **The next `-api` spec's front block is `10.241.x.y`** (10.242-10.254 are taken).
- **A phone buying the plain `/buy` in the `tv` project:**
  - Use a Pixel 7 context on `${front.origin}/buy?lang=..`.
  - For Saudi prices, give the context `extraHTTPHeaders: { 'x-vercel-ip-country': 'SA' }` (the front passes headers through).
  - The order id is the stood-in widget's `uid`.
  - Go back with `new URL(back, front.origin)`: the code is in that origin's localStorage.
- **An order's pingback `REVENUE_PAYMENT` is checked against the USD floor** whatever the widget's currency: send `19.99`/`49.99`.
- **On `e2e:web`, a TV with no licence checks as `exempt`:** the real server's bundled config locks no TV.
- **Server mutants for an `e2e:web` spec cost about 37 s each:** `pnpm build:web && playwright …` in one `cmd /c`, thanks to Turbopack's cache. Rebuild clean afterwards.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script (Omar 2026-12-03). Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd** for later calls: use absolute paths, `git -C` and `pnpm --dir`.
- **main.js (Tizen) has 7.5 KB of headroom:** keep new screens in lazy files.
- **Two lazy files can't import one module** (a shared chunk): `LAZY_COPIES` (memory iptv-store-build-test-copy).
- **`|` in a vitest `-t` filter inside `cmd /c`** skips every test: use one plain word.
- **A new `-api` spec goes in two lists:** `playwright.web.config.ts`'s `tv` testMatch and `playwright.config.ts`'s `chromium` testIgnore.
- **A switch the committed config must not carry** goes in the tests' own signed configs (`front.serve(devSignedAnswer(doc(...)))`).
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
  - No `jq` binary (`gh --jq` works), no `rev`, no `grep -P`.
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
- **Schema changes** (78x1 may need one): a local dev migration only; production waits for step 34.
- **TVs:**
  - Only the Samsung smoke check every 5th leg (next: 285), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2: the answers waiting (Paymentwall's seven questions, the website's prices, **78x1's no-ID question**, and the reversible calls);
- §1: the parallel track;
- §3: counsel (78x1's consent words join it).

The store tickets' Q3 ("a licence bought elsewhere") decides where `licence.web` may ever turn on in the committed config. It stays off there until Omar adds a rule.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
