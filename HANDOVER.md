# Lablo IPTV: relay leg 288 opening prompt (written by leg 287, 2026-12-04)

You are leg 288 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-286** did every step up to 78x4. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 287 (this one): 78y1 refined, built and merged.** PR #321 merged as `c251b7c`. On a TV with a parental PIN, Licence › "Your TVs" now asks the PIN first.
  - **The calls** (RELAY 78y1 "Refined in leg 287"):
    - only the kept code's list asks: `tvs.open(null)` asks it itself, and pushes only while the screen it was asked from is still on top;
    - a typed or phone-sent code's list ("See the TVs" on a full code) opens at once, because that code brings its own right;
    - "Add a TV" no longer asks a second PIN.
  - `9dfa623`: `seats.ts` (`open` split into `push` + the PIN), and a comment in `licence-page.ts`. Unit tests written first (5 red): seats.test +4 and 6 changed, add-tv.test, link.test.
  - `7075527`: e2e `licence-household` en/ar (Back, a wrong PIN, the right one, "Add a TV" with no second pad) and `licence-seats` (the full-code test runs with a PIN set).
  - `5c1038f`: ADR-016 §B "Built in step 78y1", architecture.md "Built in step 78y1", omar-checklist §2 (78y1's calls).
  - **Mutation** (`artifacts/mutate78y1.py`, 11 written first): 11/11 killed, each kill read at its intended test; the control survived.
  - **Checks:** `pnpm test` 14,143, lint, typecheck, `build:tv` within budget.
  - **CI:** 10/10, after a close and reopen (no check suite during a GitHub Actions incident) and one rerun of `verify (e2e throttled)`. That job's `playwright install` took 14.5 minutes and met the job's 15-minute cap.
  - `0b32d12`: 78y1 ticked in RELAY, progress-log row 287.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, step 78y2** (lines 3336-3343; grep `78y2. \*\*Jerusalem`): what leg 255 checked, the `add` entry idea, the credit, the tests.
2. **The generator** (`tools/cities/`):
   - `src/select.ts` lines 74-85: `HandEntry`, `HandList` (`names`, `exclude`).
   - `src/select.ts` lines 274-320: `selectCities`, the hand list's use, and the stale-entry check (line 308).
   - `src/hand.ts`: `names` at line 19, `exclude` at line 244. Skim only the shape.
   - `cities.ts`: the CLI (`pnpm cities`). It reads `.cache/geonames` and refuses when an Arab-country town of 50,000+ has no Arabic name.
3. **The tests:** `tools/cities/src/select.test.ts` (the hand list's cases) and `apps/tv/src/cities/cities.test.ts` (rows pinned).
4. **Memory:** iptv-prayer-times-sources (the cities section), iptv-rights-names-rule, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt (leg 287's line).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `0b32d12` (the tick) and `c251b7c` (the merge). origin/main is `c251b7c`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Step 78y2: Jerusalem (281184) listed under Palestine as «القدس» / Jerusalem.**
   1. Refine it, and write the refinement under the step:
      - the entry kind (e.g. `add: {281184: {country: 'PS', ar, en}}`), and how the stale-entry check covers it;
      - the PS row's method;
      - search spellings ("Al Quds");
      - whether the data credit's "filtered and changed by Lablo" covers a row moved to another country.
   2. Tests first (`select.test`, `cities.test`), then the code.
   3. `pnpm cities` on the cached 2026-11-29 dumps (`.cache/geonames` in the worktree: `cities15000.zip`, `alternateNamesV2.zip`, `countryInfo.txt`; never `--fresh`). The data file's diff must be this one row.
   4. The picker's e2e finds it in en and ar. Run `test/rights-names.test.ts` after `git add`. Note cities.js's size in the progress row.
   5. Mutation, docs, the full checks, then the PR routine.
3. **Then 78y3** (the relay's room cap). **78y3 must merge before step 34's relay deploy.**
4. **The Samsung smoke** is next due at leg 290.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `0b32d12` (the RELAY tick) and `c251b7c` (PR #321's merge);
  - pushed to origin; **no PR open**; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (test-only; this leg changed nothing there). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `geonames/` and `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: built in leg 286 (no server change since);
  - `dist/`: built this leg, at 78y1's code;
  - `artifacts/`: `mutate78y1.py`, its logs and `mutate78y1-out/`, the e2e, test, lint and build logs, plus leg 286's files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 287:**
  - e2e `licence-household` 2/2 and `licence-seats` 3/3, plus the Arabic screenshot of the list opened after the PIN;
  - mutation 11/11; the full `pnpm test`, lint, typecheck, `build:tv`; CI 10/10.
- **Not run:** `test:web` (no server change), text-fit (no screen changed), anything on a real TV (the smoke is due at 290).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. Step 34's migrations still to apply are listed in omar-checklist §6.

## Gotchas and lessons
**This leg (287), saved in memory:**
- **iptv-ui-test-gotchas:**
  - the Licence page's "Your TVs" button and the Your TVs list's root share the test id `licence-tvs`, and every `Button` renders `data-state`, so `[data-testid="licence-tvs"][data-state]` matched the button. Pick the list by `[data-count]`.
  - A closed PIN pad renders nothing: assert `getByTestId('pin')` has count 0, never `pad(page)` (it waits for a node that isn't there).
- **iptv-ci-media-ffmpeg-apt:**
  - during a GitHub Actions incident (githubstatus `degraded_performance`) the PR got no check suite. One close and reopen brought it about 4 minutes later; the older run was then cancelled by the newer (concurrency).
  - `verify (e2e throttled)`'s browser install ran into its 15-minute cap. The job API's `.steps[]` came back empty: read the job's log once the run completes (`gh run view <run> --log --job <job>`, grep `##[group]Run `).

**Not in memory (this step only):**
- **`tvs.open(null)` is now asynchronous** (it waits for `hasPin`). Unit tests that open the kept code's list need a settle or flush before they look at `nav.top`.
- **`addTv` is gone:** "Add a TV" is `add?.open()` straight from the list's OK.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; leg 286's list: `git show 56a2855:HANDOVER.md`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Never edit a TV source while `pnpm e2e` runs** (Vite reload). **Never start an e2e or a full `pnpm test` while a mutation run edits sources.**
- **Playwright flags:** write `--project=chromium`, and filter by `file:line` (a quoted `-g` under `cmd /c` finds no tests).
- **A new `-api` spec goes in both playwright lists;** the next one takes front block `10.240.x.y`.
- **`e2e:web` after a server commit needs `pnpm build:web` first.**
- **A zod/mini mutant must use functions** (`z.optional(x)`): a method call fails to load, which reads as a fake kill.
- **Bundle sizes:** main.js (Tizen) is 492.9 of 500 KB, settings.js 186.7 of 200, licence.js 61.1 of 200, the licence worker 120.4 of 150.
- **CI:**
  - The jobs' caps are web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each. A slow `playwright install` can eat a cap: `gh run rerun <run> --failed` once the run completes.
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the browser and media installs, the phone-remote latency race, text-fit's prayer "Alert" key press, and the XX:59 guide trap.
  - text-fit runs about 16 minutes into e2e 2/2, so a rerun started at XX:40-45 lands on XX:59: check the clock first.
  - No check suite after `gh pr create`: read githubstatus, close and reopen once, then poll `commits/<sha>/check-suites --jq .total_count`.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`; the container's psql user is `$POSTGRES_USER`.
  - Python needs `newline=""` and `-X utf8`.
  - No `jq` binary (`gh --jq` works); never a bare `git stash`; no `prettier` in the repo (lint covers it).

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, and run the rights-names test after `git add`.
  - Commit with the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (only TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - **Never call Paymentwall's API with keys.**
- **The PR routine** (memory iptv-repo-public-lablo):
  1. Run the secrets scan on the new commits (`c251b7c..HEAD`).
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:**
  - Only the Samsung smoke every 5th leg (next at 290), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2: **78y1's calls** (added this leg), 78x4's, 78x3's, 78x2's "Not now" call, 78x1's no-ID question, and the other answers waiting.
- §1: the parallel track. §3: counsel. §6: step 34's migrations to apply.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
