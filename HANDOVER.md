# Lablo IPTV: relay leg 289 opening prompt (written by leg 288, 2026-12-04)

You are leg 289 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-287** did every step up to 78y1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 288 (this one): 78y2 refined, built and merged.** PR #322 merged as `6c66492`. Jerusalem is in the city list under Palestine as «القدس» / Jerusalem (Omar's decision 12).
  - **The calls** (RELAY 78y2 "Refined in leg 288"):
    - GeoNames' row 281184 (filed under IL, `PPLA`) at its own point, 31.77 / 35.22, ranked by its population (971,800). East Jerusalem (7303419, PS, `PPLX`) stays out: it is 0.02° away, under 10 seconds of prayer time.
    - `tools/cities/src/hand.ts` gets a third map, `add` (`HandAddition`: `country`, `ar`, `en`, optional `also`). The one entry: `281184: { country: 'PS', ar: 'القدس', en: 'Jerusalem', also: 'Al Quds' }`.
    - The stale-entry check: an `add` id is stale when its row is gone, is already a candidate where GeoNames files it, or is no candidate under its new country. An id in both `add` and `names`/`exclude` throws, and so does an unusable Arabic name.
    - Palestine's prayer method comes from the country table (Egypt's). The credit's "filtered and changed by Lablo" covers the move; the cities README lists it.
  - `8949937`: `select.ts`, `hand.ts`, `cities.ts` (its message now says "entries that no longer apply"), `cities-data.ts` (one row added, checked row by row: 2,310 cities), select.test +5, cities.test +2. The tests were written first (7 red).
  - `33bf6af`: e2e `city-picker` en/ar finds it by «القدس» and "jerusalem" ("Jerusalem, Palestine" / «القدس، فلسطين»).
  - `a821ec7`: RELAY refinement, the cities README, architecture.md "Built in step 78y2".
  - **Mutation** (`artifacts/mutate78y2.py`, 12 mutants listed before the code was written): 12/12 killed, each kill read at its intended test; the control survived.
  - **Checks:** `pnpm test` 14,150, lint, typecheck, `build:tv` (cities.js 114.0 of 200 KB; main.js unchanged).
  - **CI:** 10/10 at the first run.
  - `922ec72`: 78y2 ticked in RELAY, progress-log row 288.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, step 78y3** (lines 3353-3360; grep `78y3. \*\*The relay's cost guard`): the cap of 50 live rooms per address, a room counts until it ends, what the relay keeps, the cost count, the tests, the docs.
2. **The relay worker** (`apps/relay/src/`):
   - `worker.ts` (77 lines): the `Env` (`OPEN_LIMIT` at line 15) and the deps (line 71).
   - `http.ts` (74 lines): `POST /v1/rooms` and the open limit's 429 at line 51 (`Retry-After: 60`, the relay's CORS).
   - `address.ts`: `rateKey` at line 51 (IPv6 by its /64).
   - `room.ts` (285 lines): the room Durable Object. Read only its end paths: the TV closes it, its 12 h, empty.
   - `fakes.ts` and `wrangler.json` (16 lines): the Durable Object bindings and migrations.
3. **ADR-017** (`docs/adr/ADR-017-realtime-relay.md`): line 219 (the cost guard decided), lines 209-220 ("Rate limits", "Abuse and load"), lines 221-227 ("What the relay never sees").
4. **Runbook** `docs/runbooks/relay.md` line 134, "What abuse could cost".
5. **Tests:** `pnpm test:relay` (`vitest.relay.config.ts`) and `pnpm load:relay` (`vitest.relay-load.config.ts`).
6. **Memory:** iptv-relay-workerd-gotchas (10 opens a minute, an address of the test's own, hibernation close timing, fakes must answer pings), mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race, iptv-ci-media-ffmpeg-apt.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `922ec72` (the tick) and `6c66492` (the merge). origin/main is `6c66492`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Step 78y3: the relay's cost guard, 50 live rooms per address.**
   1. Refine it, and write the refinement under the step:
      - the address object: its name (a keyed hash of `rateKey`'s output, never the address itself) and its binding and migration in `wrangler.json`;
      - how a room tells that object it has ended (the TV closes it, its 12 h, empty), and the alarm sweep for lost messages;
      - the 429 over the cap (the open limit's shape and CORS);
      - the cost per open: read Cloudflare's Durable Objects pricing page (SQLite row writes billed from January 2026, requests). Put a URL and a quote in the runbook.
   2. Tests first: test:relay (the cap from one address, another address unaffected, an ended room frees its place, the alarm's sweep) and load:relay's flooder against the cap.
   3. Code, mutation, docs (ADR-017 "Abuse and load", runbook relay.md, architecture.md), the full checks, then the PR routine. CI's `relay` job must be green.
   4. **78y3 must merge before step 34's relay deploy.** It deploys nothing itself (`wrangler dev` only).
3. **Then step 79** (Family helper, PLAN-2 §6.4), after 78y3.
4. **The Samsung smoke is due at leg 290**, when the TV answers by itself (memory iptv-samsung-tv).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `922ec72` (the RELAY tick) and `6c66492` (PR #322's merge);
  - pushed to origin; **no PR open**; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (test-only; this leg changed nothing there). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*` (incl. `geonames/` and `rollup-wasm/`), `apps/web/src/generated/prisma`;
  - `apps/web/.next`: built in leg 286 (no server change since);
  - `dist/`: built this leg, at 78y2's code;
  - `artifacts/`: `mutate78y2.py`, its log and `mutate78y2-out/`, the e2e, test, lint, typecheck and build logs (`*78y2*`), screenshots `city-picker-{en,ar}-jerusalem.png`, plus earlier legs' files.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 288:**
  - e2e `city-picker` 4/4 (en and ar), plus the Arabic screenshot of the row;
  - the data diff checked row by row (one row added);
  - mutation 12/12; the full `pnpm test`, lint, typecheck, `build:tv`; CI 10/10.
- **Not run:** `test:web` and `test:relay` (no server or relay change), text-fit (no screen changed: a new data row; the e2e checks it isn't cut), anything on a real TV (the smoke is due at 290).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. Step 34's migrations still to apply are listed in omar-checklist §6.

## Gotchas and lessons
**This leg (288), saved in memory:**
- **iptv-prayer-times-sources** (the cities section):
  - `hand.ts`'s `add` map and its stale rules.
  - To peek at the cached GeoNames dumps, write a `.mts` script in the job's tmp folder. It imports `tools/cities/src/zip.ts` by `file:///` URL and runs with the worktree's `node_modules/.bin/tsx`. A `.ts` outside the repo compiles as CommonJS ("Top-level await is currently not supported").
  - Check a regenerated `cities-data.ts` row by row: each field is one line, so `git diff --stat` shows 8 changed lines for a single row.

**Not in memory (this step only):**
- **`HandList.add` is required:** a new HandList literal in a test needs `add: {}`.
- **Searching «قدس»** finds only Jerusalem today. No other row has a word that starts with «قدس».

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"; leg 286's list: `git show 56a2855:HANDOVER.md`; leg 287's: `git show 3b6c9d1:HANDOVER.md`):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Never edit a TV source while `pnpm e2e` runs** (Vite reload). **Never start an e2e or a full `pnpm test` while a mutation run edits sources.**
- **Playwright flags:** write `--project=chromium`, and filter by `file:line` (a quoted `-g` under `cmd /c` finds no tests).
- **A new `-api` spec goes in both playwright lists;** the next one takes front block `10.240.x.y`.
- **`e2e:web` after a server commit needs `pnpm build:web` first.**
- **A zod/mini mutant must use functions** (`z.optional(x)`): a method call fails to load, which reads as a fake kill.
- **Bundle sizes:** main.js (Tizen) is 492.9 of 500 KB, settings.js 186.7 of 200, cities.js 114.0 of 200, licence.js 61.1 of 200, the licence worker 120.4 of 150, the TV's relay worker (`packages/data/src/relay.worker.ts`) 114.4 of 150.
- **CI:**
  - The jobs' caps are web 15, e2e throttled 15, e2e 1/2 and 2/2 25 minutes each. A slow `playwright install` can eat a cap: `gh run rerun <run> --failed` once the run completes.
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the browser and media installs, the phone-remote latency race, text-fit's prayer "Alert" key press, and the XX:59 guide trap.
  - text-fit runs about 16 minutes into e2e 2/2, so a rerun started at XX:40-45 lands on XX:59: check the clock first.
  - No check suite after `gh pr create`: read githubstatus, close and reopen once, then poll `commits/<sha>/check-suites --jq .total_count`.
  - CI's `relay` job was skipped this leg (no relay change); 78y3 needs it green.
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
  - Never call Cloudflare's API or deploy anything (78y3 is `wrangler dev` only).
- **The PR routine** (memory iptv-repo-public-lablo):
  1. Run the secrets scan on the new commits (`6c66492..HEAD`).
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
All in [docs/omar-checklist.md](docs/omar-checklist.md). Nothing new this leg: 78y2 carried out his decision 12.
- §2: 78y1's calls, 78x4's, 78x3's, 78x2's "Not now" call, 78x1's no-ID question, and the other answers waiting. This includes whether 50 live rooms per address (78y3) is the right number.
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
