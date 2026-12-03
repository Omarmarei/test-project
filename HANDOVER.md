# Lablo IPTV: relay leg 284 opening prompt (written by leg 283, 2026-12-03)

You are leg 284 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-282** did every step up to 78x1a, plus 78x1b's build. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 283 (this one): two steps merged, so 78x (the trial's loopholes) is done.**
  - **78x1b** ("Not now" means no free trial on the TV): PR #317, merged as `ebe0e5e`.
    - Leg 282 had left the `e2e:web` spec unrun. It passed 2/2 here after a fresh `build:web`.
    - The consent-note mutant was killed at `onboarding.spec.ts:194`.
    - CI went 10/10 after one rerun (the extras setBusy race).
  - **78x2** (a TV that never reaches our server locks after 42 days): PR #318, merged as `c601ef2`. CI went 10/10 after one rerun (the phone-remote latency race).
    - **The policy:** `neverOnlinePolicy()` in `packages/data/src/config-policy.ts`. Its `neverOnline` flag makes `licenceStatus` count the 42 days even after "Not now".
    - **How main picks it:** `licencePolicyOf` in `apps/tv/src/licence/licence-schedule.ts`.
      - A config answer of `none` gives `undefined` (wait) until this start's fetch answers, then the policy if that fetch failed too.
      - A verified doc decides as before.
    - **The switch:** `__NEVER_ONLINE_LOCK__`, from `neverOnlineLockFor` in `tv-defines.config.ts`.
      - It is on only in a TV build with a production API, so it stays off until step 34.
      - The desktop takes `?never-online=1` (`readNeverOnline`, `apps/tv/src/data/params.ts`).
    - **Checks:** e2e `licence-never-online.spec.ts` 4/4; mutation 13/13 (`artifacts/mutate78x2.py`); `pnpm test` 14,129; `build:tv` main.js 492.9 KB.
- RELAY is ticked for 78x, 78x1, 78x1b and 78x2, with progress-log rows. The tick commit `1db7d4d` is pushed.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3292-3296:** the 78y block's header, and **78x3** with its "Refine carefully" and "Tests first" lines. Lines 3297-3300 (78x4) only if 78x3 turns out small.
2. **ADR-016 §D** (`docs/adr/ADR-016-licence-trial-token-household.md`, from line 128): what the token says, today's rule ("a TV whose trial began, and that now matches no locking rule, is `exempt`"), and 71b1.
3. **The server's licence code:**
   - `apps/web/src/server/licence.ts`: its header (line 18, "the rule is today's"), the request's rule input (line 195, `requestCountry`), then `claimTv` and `tokenFor` (grep them).
   - `apps/web/prisma/schema.prisma`'s `model Trial` (line 119).
   - `packages/protocol/src/rules.ts`: `matchesRule` (75) and `licenceRuleFor` (91).
4. **Memory:** iptv-web-backend-gotchas (Postgres race tests, raw SQL timestamps, "a new `Trial` column breaks two exact-row tests, never overload `lockFrom`" from leg 281, local migrations), iptv-repo-public-lablo, gh-pr-checks-watch-race, mutation-script-windows.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `1db7d4d`, then `c601ef2`. origin/main is `c601ef2`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **78x3, a sticky lock against country hopping (decision 15).** Refine first, as its step says:
   - **Omar's switch-off must still work:** a store, platform or version switched off gives `exempt`. So must a country he switches off, for TVs whose trial began there.
   - **The candidate:** evaluate today's rule with the trial's own country, kept on the `Trial` row when it began, instead of the request's country.
   - **Keep only a country code**, nothing more personal.
   - **A real mover:** a bought licence stays; only an unlicensed trial is sticky.
   - **The TV's own matching:** does `licence-state` and 78x2's never-online path have to agree? The never-online policy has no rule, so likely not; say so in the ADR.
   - **The schema** gets a local dev migration only. **Never overload `lockFrom`.**
   - **The docs:** amend ADR-016 §D.
   - Write the refinement under the step, then: tests first (Postgres), mutation, `test:web`, the PR routine.
3. **Then, in order:** 78x4 (cap seat changes per household), 78y1 (Your TVs asks the parental PIN), 78y2 (Jerusalem in the city list), 78y3 (the relay's room cap). **78y3 must merge before step 34's relay deploy.**
4. **The Samsung smoke** is due in leg 285 (every 5th leg), only if the TV answers by itself. Legs 275 and 280 skipped it: the PC was on home Wi-Fi.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - This handover's commit, on `1db7d4d` (the RELAY tick), on `c601ef2` (the merge of PR #318) = origin/main.
  - Pushed; no PR open; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203190043_trial_no_trial` (test-only). **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`, `apps/web/src/generated/prisma`;
  - `apps/web/.next`, built in this leg from `ebe0e5e`'s server, which `c601ef2` didn't change;
  - `dist/`, built in this leg from 78x2;
  - `artifacts/`:
    - the scripts `mutate78x1b.py` and `mutate78x2.py`, with their `-out/` folders and `-<group>.log` files;
    - the logs `e2eweb78x1b.log`, `e2e78x2.log`, `unit78x2.log`, `lint78x2.log`, `build78x2.log` and `buildweb78x1b.log`;
    - screenshots `artifacts/screenshots/licence-never-online-{en,ar}-day43.png`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 283:**
  - lint (whole repo), typecheck, `pnpm test` 14,129, the rights-names test, `build:tv`;
  - e2e `licence-never-online.spec.ts` 4/4;
  - `e2e:web` `licence-no-trial-api.spec.ts` 2/2;
  - mutation: 78x1b's e2e 2/2, 78x2's 13/13. Every kill was read at its intended test, and every control survived;
  - CI 10/10 on PRs #317 and #318.
- **Not run:** `verify:engines` (no CSS change), `test:web` (no server change), text-fit (no new text).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34, which must apply `20261203190043_trial_no_trial` with the rest.

## Gotchas and lessons
**This leg (283), saved in memory:**
- **A TV that never reaches a server, in e2e:** add `&never-online=1`, and abort both `**/v1/config` and `**/v1/licence/check` with `page.route` (iptv-ui-test-gotchas, "Leg 283").
- **`e2e:web` after a server commit needs `pnpm build:web` first.** Compare `apps/web/.next/BUILD_ID`'s time with `git log -1 -- apps/web/src`.
- **From step 34, store builds count 42 days with no config** (iptv-samsung-tv). Setting `PRODUCTION_API_BASE` turns `__NEVER_ONLINE_LOCK__` on, so a test TV build that can't reach a config shows a countdown and locks 42 days after its first start.
- **Background CI polls can be reaped under memory pressure** (one was, mid-wait). Don't restart it in the background. Bounded foreground loops of up to 9 minutes, with the script in the scratchpad, finished the wait.

**Not in memory (this step only):**
- **A config's `load` answer is `none` with `failure: null`; a failed fetch is `none` with a failure.** `licencePolicyOf` uses that to tell "not fetched yet this start" from "fetched and failed".
- **78x3's refinement names "the never-online path of 78x2".** That path has no rule (`lockFrom` 0, no country), so a country can't switch it off. Only a fetched doc can, which then replaces it.

**Still true from earlier legs** (full lists: `git show 8e9970c:HANDOVER.md` and `git show 01a862c:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Never edit a TV source while `pnpm e2e` runs** (Vite reload).
- **Playwright flags:** write `--project=chromium`, and filter by `file:line` (a quoted `-g` under `cmd /c` finds no tests).
- **A new `-api` spec goes in both playwright lists;** the next one takes front block `10.240.x.y`.
- **Bundle sizes:** main.js (Tizen) is 492.9 of 500 KB, settings.js 186.7 of 200. Keep new screens in lazy files.
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race (this leg), artifact-upload ECONNRESET, the media installs, and the phone-remote latency race (this leg).
  - e2e 2/2's 25-min cap after a slow install: `gh run rerun <run> --failed`.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`.
  - Python needs `newline=""` and `-X utf8`.
  - No `jq` binary (`gh --jq` works); never a bare `git stash`.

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
  4. Poll in bounded loops; merge on green with `gh pr merge N --merge`.
  5. Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:**
  - Only the Samsung smoke every 5th leg (next: 285), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2, **new this leg:** 78x2's call to confirm. A never-online TV that said "Not now" gets the 42 days, not a lock from the start. The count is on only once step 34 gives the production server.
- §2: 78x1's no-ID question (a platform that gives no ID keeps its trial until he answers), and the other answers waiting.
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
