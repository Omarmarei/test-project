# Lablo IPTV: relay leg 285 opening prompt (written by leg 284, 2026-12-04)

You are leg 285 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-283** did every step up to 78x2. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 284 (this one): 78x3 merged** (a sticky lock against country hopping, decision 15). PR #319, merged as `bfcf626`; the RELAY tick `fa155a7` is pushed.
  - **The server:** once a TV's trial began under a locking rule, the rules are matched with the country it began in, never the request's.
    - The country is `Trial.lockCountry`, written in the same statement as the first `lockFrom`.
    - In `apps/web/src/server/licence.ts`: `ruleInputOf` picks the input, `lockFromOf` writes the country, and `endTrial` (the lock voucher) writes it only with a first date.
  - **Omar's switch-off still works:** the TV's platform, its version or the trial's own country switched off, no rule, and no policy each give `exempt`. A licence wins anywhere.
  - **The TV** (`packages/data/src/licence-state.ts`): past a token's hold, a config with the lock off no longer frees a `trial` or `locked` token. The TV reads `locked` (`unchecked`).
  - **The migration** is `20261204090000_trial_lock_country`: `lockCountry TEXT` with CHECK `Trial_lockCountry`. It is applied to the local dev database only.
  - **Checks:**
    - Postgres tests written first; `test:web` 380; `pnpm test` 14,130;
    - mutation 21/21 (`artifacts/mutate78x3.py`);
    - e2e `licence-time` and `licence-lock` 17/17; text-fit 4/4 locally;
    - lint, typecheck, rights-names, `build:tv`.
  - **CI** went 10/10 after two reruns of `verify (e2e 2/2)`, both in text-fit and neither from this change (see the gotchas).
  - **Docs:** ADR-016 §D (the "Built in step 78x3" bullet), §E and §G; architecture.md "Built in step 78x3"; runbook licence.md support item 7; omar-checklist §2 (78x3's three calls).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3303-3306:** step **78x4**, its "Refine against" and its "Tests first" lines. Read lines 3307-3310 (78y1) only if 78x4 turns out small.
2. **ADR-016 §B** (`docs/adr/ADR-016-licence-trial-token-household.md`, from line 76): the household, its seats, who may remove a seat.
3. **The server:**
   - `apps/web/src/server/licence.ts`: `LICENCE_LIMITS` (line 130), `lockHousehold`, `seatIn` (about line 456) and `removeSeat` (about line 530). Grep the names; the lines moved in 78x3.
   - `apps/web/prisma/schema.prisma`'s `model Household` and `model Seat` (from about line 140).
   - The support CLI: `apps/web/admin/licence-cli.ts`, and its tests in `apps/web/test/licence-admin.web.test.ts`.
4. **The TV:** `apps/tv/src/licence/screens/seats.ts` and `SeatsScreens.tsx` (the removal and its failures), and their words in en-licence.ts and ar.
5. **Memory:** iptv-web-backend-gotchas (legs 275, 281 and 284: race tests, a new column's exact-row tests, local migrations, CHECKs), iptv-text-fit-check, iptv-ui-test-gotchas, iptv-repo-public-lablo, gh-pr-checks-watch-race, mutation-script-windows.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `fa155a7`, then `bfcf626`. origin/main is `bfcf626`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **The Samsung smoke is due this leg** (every 5th leg), only if the TV answers by itself (memory iptv-samsung-tv and iptv-tv-autonomous-muted). Rescan `:8001` first. Legs 275 and 280 skipped it because the PC was on home Wi-Fi. If it doesn't answer, skip it and say so.
3. **78x4: cap seat changes per household** (decision 15). Refine first, as its step says, and write the refinement under it:
   - **The number and the window:** about 5 removals in 30 days. Decide whether a join after a removal counts. The first 5 joins stay free.
   - **Counted under the household row's lock** (`lockHousehold`'s `SELECT … FOR UPDATE`), as seats are.
   - **The schema:** a local dev migration only. A new column on `Household` changes `database.web.test.ts`'s column list.
   - **The TV:** a clear refusal in en and ar, saying when the TV can change again, or to contact support. This needs a text-fit look.
   - **Support:** a CLI command resets the count (runbook licence.md).
   - **Then:** tests first (Postgres: the cap at N and N+1, the window's end, two households side by side, the reset; the TV's refused screen in en and ar in e2e), mutation, `test:web`, text-fit, then the PR routine.
4. **Then, in order:** 78y1 (Your TVs asks the parental PIN), 78y2 (Jerusalem in the city list), 78y3 (the relay's room cap). **78y3 must merge before step 34's relay deploy.**

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `fa155a7` (the RELAY tick), on `bfcf626` (the merge of PR #319) = origin/main;
  - pushed; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204090000_trial_lock_country` (test-only). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`, `apps/web/src/generated/prisma` (regenerated for `lockCountry`);
  - `apps/web/.next`, from leg 283: it predates 78x3's server change, so run `pnpm build:web` before any `e2e:web`;
  - `dist/`, built this leg from 78x3;
  - `artifacts/`: `mutate78x3.py` with `mutate78x3-out/` and its `-data`/`-web1`/`-web2` logs, plus the logs `web78x3-red.log`, `web78x3-green.log`, `testweb78x3.log`, `typecheck78x3.log`, `lint78x3.log`, `unit78x3.log`, `build78x3.log`, `e2e78x3.log` and `textfit78x3.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 284:**
  - the new Postgres tests failed on the old code (11 red), then passed;
  - `test:web` 380, `pnpm test` 14,130, lint, typecheck, rights-names, `build:tv`;
  - mutation 21/21: every kill read at its intended test, and every control survived;
  - e2e `licence-time` and `licence-lock` 17/17, and `text-fit` 4/4 on the branch;
  - CI 10/10 on PR #319.
- **Not run:** `e2e:web` (no route or answer shape changed); `verify:engines` (no CSS); a text-fit look (no new text).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34, which must apply `20261203190043_trial_no_trial` and `20261204090000_trial_lock_country` with the rest.

## Gotchas and lessons
**This leg (284), saved in memory:**
- **Write a sibling column only with a first value, in the same UPDATE:** `CASE WHEN "lockFrom" IS NULL THEN $c::text ELSE "lockCountry" END`, since a SET's right-hand sides read the old row. A race test whose competitor writes the date with a **null** country kills both the "always overwrite" and the `COALESCE` mutants (iptv-web-backend-gotchas, "Leg 284").
- **`lockFrom` = max(`firstSeen`, the rule's `from`):** `firstSeen` is the TV's first request ever, not its first check under a lock. One of my tests assumed otherwise.
- **A CHECK on a country code:** list the letters rather than trust `[A-Z]` under a collation. A raw `pg` UPDATE with a `Date` param stores local time.
- **text-fit flakes on `verify (e2e 2/2)`** (iptv-ci-media-ffmpeg-apt, "Leg 284"):
  - a new one: the prayer time's "Alert" lost a key press (`notice`, not `pause`, at `text-fit.spec.ts:561`);
  - the XX:59 guide trap. text-fit runs about 16 minutes into the job, so a rerun started at XX:40-45 lands on XX:59. Check the clock before a rerun, and run text-fit locally meanwhile (2 minutes).

**Not in memory (this step only):**
- **78x3's consequences, which Omar may overturn** (omar-checklist §2):
  - a real mover is held after a pass ends;
  - it works both ways: a TV in a lock-off country that once reaches us through a locking country is held to that country's rule;
  - support can't move a trial's country.
- **The TV's lock-off path** now keys on the token's state. `licensed` and `exempt` tokens past their hold still read by the TV's own rule.

**Still true from earlier legs** (full lists: `git show 8e9970c:HANDOVER.md` and `git show 01a862c:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Never edit a TV source while `pnpm e2e` runs** (Vite reload).
- **Playwright flags:** write `--project=chromium`, and filter by `file:line` (a quoted `-g` under `cmd /c` finds no tests).
- **A new `-api` spec goes in both playwright lists;** the next one takes front block `10.240.x.y`.
- **`e2e:web` after a server commit needs `pnpm build:web` first.**
- **Bundle sizes:** main.js (Tizen) is 492.9 of 500 KB, settings.js 186.7 of 200, the licence worker 120.1 of 150. Keep new screens in lazy files: licence.js carries the household screens.
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the media installs, the phone-remote latency race, and the two text-fit ones above.
  - e2e 2/2's 25-minute cap after a slow install: `gh run rerun <run> --failed`.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`.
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
  1. Run the secrets scan on the new commits.
  2. Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  3. Wait about 25 s, push, then `gh pr create --body-file`. About 20 s later, confirm all 10 checks.
  4. Poll in bounded foreground loops of up to 9 minutes (the script was in the leg's scratchpad: rewrite it). Merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:**
  - Only the Samsung smoke every 5th leg (this one, 285), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2, **new this leg:** 78x3's calls to confirm (a mover is held after a pass ends; it works both ways; support can't move a country).
- §2: 78x2's "Not now" call, 78x1's no-ID question, and the other answers waiting.
- §1: the parallel track. §3: counsel.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
