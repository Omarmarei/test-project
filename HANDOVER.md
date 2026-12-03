# Lablo IPTV: relay leg 277 opening prompt (written by leg 276, 2026-12-03)

You are leg 277 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-275** did every step up to 78w3b. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 276 (this one):**
  - **Refined 78w4** (RELAY lines 3201-3209) and **split it** into **78w4a** (the website's half) and **78w4b** (the TV's half: the config switch and the QR screen). The design:
    - **The QR ties the page to the TV's household id.** The TV's "Buy on your phone" runs the store offers' create run, then shows `<API base>/buy?h=<household id>&lang=`.
    - **Paymentwall's `uid` is the household as 64 hex**, the LG's form. So 71c2's household pingback gives the licence unchanged: no new order kind, no table, no code.
    - **The page doesn't confirm the payment;** the TV does. On 78w4b's QR screen the TV checks every 10 s for 10 minutes.
    - **Two switches, both off by default.** The TV shows the QR only where the signed config's new `licence.web` rules match (78w4b). The server sells only while `LABLO_WEB_PRICES` is set.
  - **78w4a, partial: built, tested and committed (`bd3f5a2`), not merged.**
    - **The order route:** `sale.ts`'s body takes `{product, lang, household}`. Its household branch counts the household (404 when unknown) and signs the widget with `householdUid`. It answers `{amount, currency, widget}` and writes nothing.
    - **The page:** `?h=` and `?paid=1` views in `page.tsx`, `order.ts`, `api.ts`, `flow.ts` (`firstView`, `startTvOrder`) and `BuyPage.tsx`, plus ten `buy.tv*` words in en and ar.
    - **Tests:** sale units +2, `sale.web` +5, buy units +10, `buy.spec.ts` +3.
    - **Gates, all green:** lint, typecheck, `pnpm test` 14,039, `test:web` 365, `buy.spec.ts` 12/12.
    - **Mutation:** unit 17/17, web 6/6.
  - **Stopped at the context check** (a mid-step stop). What's left is listed under 78w4a in RELAY.md.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, by line range only** (it's over 1 MB):
   - lines 3199-3226: 78w4's refinement, 78w4a with "Leg 276 (partial)" and "Left, in order", and 78w4b.
2. **`artifacts/mutate78w4a.py`'s docstring** (the hand list; gitignored, present in the worktree).
3. **For the docs, read only the 78w3b entries and copy their shape:**
   - ADR-016 line 235 ("Built in step 78w3b");
   - `docs/architecture.md` line 2623;
   - `docs/runbooks/web.md` line 1246, "The buy page, `/buy` (steps 78w3, 78w3c)";
   - `docs/omar-checklist.md` §2's reversible calls (grep `78w3b`).
4. **Memory:** iptv-web-backend-gotchas (leg 276's entry), mutation-script-windows (page mutants), iptv-repo-public-lablo, gh-pr-checks-watch-race.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `bd3f5a2` (78w4a partial), then `db00f24`.
   - `origin/main` is still `1d949a4`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **Finish 78w4a:**
   1. **Page mutants.** First run `python -I -X utf8 artifacts/mutate78w4a.py patterns`; it should say 34, bad none.
      - Then `... page control-comment pg/h-unread pg/paid-unread bp/tv-ignored`, then `... page bp/switch-drops-h bp/how-shown bp/pass-line bp/no-tv-body bp/link-title`.
      - Each mutant runs `build:web` plus one `buy.spec.ts` test by line (475 for the English TV test, 554 for the broken link), about 60-90 s.
      - Read each kill's failing assertion in `artifacts/mutate78w4a-out/page-*.txt`.
      - **If a line number moved** (an edit to buy.spec.ts), fix `TV_EN` and `TV_LINK` in the script first: `grep -n "^test('a TV" apps/web/e2e/buy.spec.ts`.
      - Afterwards run `pnpm build:web` clean.
   2. **Docs:**
      - ADR-016 §F "Built in step 78w4a": the household as `uid` (64 hex); no order, no code, nothing written; 404 for an unknown household; the success URL `?h=&paid=1`; the page not confirming.
      - The §F route table's order row: the optional `household`.
      - architecture.md "Built in step 78w4a".
      - Runbook web.md: the `?h=` views.
      - `docs/omar-checklist.md` §2: the reversible calls.
   3. **Finish:** `git add`, then the rights-names test, commit, and the PR routine (step 4). Tick 78w4a with its PR and merge, and replace the progress row's "(this leg's commit)" with `bd3f5a2`.
3. **Then 78w4b** (RELAY lines 3222-3226): the config switch (`licencePolicy.web` in `packages/protocol`, sign-config's checks, the dev config) and the TV's QR screen in licence.js.
   - **Read first:** `apps/tv/src/licence/screens/buy.ts` (the create run, `awaitLicence` and `confirm`, `paidArrived`), `LinkScreen.tsx` (its `QrCode` use), core's `encodeQr`, and `tools/build/src/lazy-files.test.ts` (the `only` lists: `qr.ts` is remote.js's today).
   - A TV-side change: the budgets (memory iptv-tv-bundle-polyfills) and text-fit.
   - It may take two legs; split it in RELAY if so.
4. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff 1d949a4..HEAD`. In a grep bracket, put `-` last: `[A-Za-z0-9_/+-]`.
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 30 s (`timeout 32 tail -f /dev/null`), push, then `gh pr create --body-file`.
   - Confirm the checks after about 25 s. A web-only PR shows 10, and its TV e2e parts pass in seconds.
   - Poll in bounded loops of up to 9 minutes, and merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
5. **Afterwards:**
   - 78w5 (e2e of both paths, mutation, ADR-016 amended);
   - 78x1 (its "no ID at all" part is `[needs Omar]`), 78x2, 78x3, 78x4;
   - 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
   - **The Samsung smoke check is due at leg 280.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `bd3f5a2` on `db00f24` on `78a960d` on `1d949a4` (= origin/main). **No PR is open**, and the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). 78w4a added no migration. **Nothing is in production.**
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`, `dist/`, and `apps/web/.next` (built from `bd3f5a2`'s sources, unmutated).
- **In `artifacts/`:** `mutate78w4a.py`, `mutate78w4a-out/` (unit and web results), `build78w4a.log`, `e2e78w4a.log`, `unit78w4a.log`, `web78w4a.log`, `lint78w4a.log`, and screenshots `buy-tv-*`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 276:**
  - lint (whole repo), typecheck (apps/web and root);
  - `pnpm test` 14,039 passed; `pnpm test:web` 365 passed;
  - `buy.spec.ts` 12/12 against `next start`: the three new tests, the TV licensed by a signed pingback, fits at 412 and 320 px in en and ar; I looked at two shots;
  - mutation unit 17/17, web 6/6, each kill read at its intended check;
  - the rights-names test after `git add`.
- **Not verified yet:**
  - the page mutants;
  - the whole `e2e:web` locally (CI runs it);
  - CI (no PR yet).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (276), saved in memory (iptv-web-backend-gotchas):**
- **A household id goes to Paymentwall as 64 hex** (`householdUid`), since a `uid` is alphanumeric. `pingbackHouseholdId` reads it back.
- **The protocol's `bytes32` already refuses a non-canonical last character,** so an id it takes round-trips through hex exactly.
- **In e2e, a scripted TV on a household** uses `householdKeys` and `sealSeatLabel`, then `POST /v1/licence/household` with `origin: 'null'` (`buy.spec.ts`'s `tvOnCode` and `tvCheck`). The e2e server's policy isn't null: before a payment, assert `not.toBe('licensed')`, not `exempt`.
- **Writing the mutation hand list first found a test gap before any run:** the Arabic household test didn't check `ag_name`. The check was added, and `c/name-english` was then killed.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script (Omar 2026-12-03). Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd** for later calls: use absolute paths, `git -C` and `pnpm --dir`.
- **Page mutants:** `build:web` plus one e2e test by `file:line`, 4-5 per foreground call; rebuild clean afterwards.
- **Web server:**
  - `next start`'s `request.url` says `localhost`: use `pageOrigin`.
  - Read a navigated-away body with `route.fetch`.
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
  - **Never call Paymentwall's API with keys**, its test keys included: the widget URL is only built, and e2e stands in for its host with `page.route`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:**
  - Only the Samsung smoke check every 5th leg (next: 280), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md): §2, the answers waiting (Paymentwall's seven questions, the website's prices, 78x1's question, the reversible calls); §1, the parallel track; §3, counsel.

The store tickets' Q3 ("a licence bought elsewhere") decides whether the QR may ever turn on in a store, so 78w4b builds it behind `licence.web`, off by default. 78w4's design calls are reversible until step 34; none needed Omar this leg.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5 (checks 1-21). Nothing new to click yet: the QR's TV screen is 78w4b. Optionally, `/buy?h=<a household id>` can be opened locally once a local TV has a Lablo code.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
