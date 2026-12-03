# Lablo IPTV: relay leg 282 opening prompt (written by leg 281, 2026-12-03)

You are leg 282 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-280** did every step up to 78w5. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 281 (this one): 78x1 refined and split; 78x1a done. PR #316 merged as `58393fd`** (CI 10/10 after one rerun).
  - **The refinement** (RELAY under 78x1, about lines 3261-3269):
    - The request carries `"trial":false`; the server keeps it on the TV's row as `Trial.noTrial` and counts 0 days from the lock-on date. A modified client can lie either way; what closes is the honest app's reinstall loophole.
    - Settings has no switch to allow the ID later; if one comes, the kept seed stays (no trial).
    - A platform that gives no ID keeps its trial until Omar answers omar-checklist §2 ("Step 78x1's question").
  - **78x1a, built** (no TV change yet: main doesn't pass `declined`):
    - protocol `appFields.trial` (optional boolean);
    - server `claimTv` writes `noTrial`, `tokenFor` 0 days (migration `20261203190043_trial_no_trial`, local only);
    - data layer `LicenceRunRequest.declined`, the kept record `{source: 'seed', master, trial: false}`, `fields()` sends `,"trial":false`, `licenceStatus`'s optional `trial` (0 days with no token).
  - Postgres +8, data units +12, protocol samples +2. Mutation `artifacts/mutate78x1a.py` 16/16. ADR-016 §A "Built in step 78x1a" and §D; architecture.md "Built in step 78x1a".

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, by line range only** (over 1 MB):
   - **Your step, 78x1b:** line 3274 (and 78x1a's done note just above it, about 3273). The refinement is about 3261-3269.
   - **78x2** (after it): 3276-3278.
2. **The code 78x1b touches:**
   - `apps/tv/src/main.tsx`: the licence schedule's `request` (about line 235). It builds from `backupCall()`, which returns only `secret`. To pass `declined`, read the profile's consent too, e.g. `consentOf(profile) === false` (`backupCall` at about line 195 already reads the profile).
   - The reason: `packages/data/src/licence-state.ts` (`LicenceLockReason`, `licenceStatus`; `trial` is in the input), `apps/tv/src/env.d.ts:42`, `apps/tv/src/licence/licence-schedule.ts:93` (the kept reason's reader) and `:113`, `apps/tv/src/licence/screens/LockCard.tsx:19,42`, `LicencePage.tsx:54`, `lock-card.ts:108`.
   - Words: `apps/tv/src/i18n/en.ts` about lines 149-154 (`onboarding.consent*`), `ar.ts` about 137, `apps/tv/src/i18n/en-licence.ts:23` (`licence.over`); the consent screen is `apps/tv/src/onboarding/OnboardingApp.tsx`.
3. **ADR-016:** §A's "Built in step 78x1a" (grep it) and §E (grep `### E.`).
4. **Memory:** iptv-ui-test-gotchas (text-fit, Arabic strings), iptv-text-fit-check, iptv-i18n-on-demand (en-licence vs en.ts), iptv-web-backend-gotchas ("Leg 281"), mutation-script-windows.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, then `9a32c7e` (the RELAY tick), then `58393fd` (= origin/main, PR #316's merge).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **78x1b, "Not now" on the TV.** Today a no-trial TV with no token reads `unchecked`, and one with a server `locked` token reads `over` ("Your trial or pass has ended"), which is wrong for a TV that never had a trial.
   - **Main passes `declined`** (only `consent === false`; `null` and a no-ID platform keep a trial).
   - **The reason `no-trial`:** in the data layer, where a no-trial TV is locked by a server `locked` token or by its own count. Then the kept reason's reader, `env.d.ts`, the lock card, and the Licence page's line ("This TV has no free trial…").
   - **The consent screen's sentence** that refusing means no free trial, in en and ar. Mark it as counsel's draft (a comment in the catalogs) and add it to omar-checklist §3.
   - **Tests:**
     - e2e en/ar: "Not now" then a locking rule shows the lock card from the first start; "Allow" gives the trial.
     - `e2e:web` against the real API: the row is locked from its first check (a new `-api` spec takes front block `10.241.x.y`).
     - Text-fit for the consent screen and the lock card; `verify:engines --self-test` if CSS or layout changes.
     - Mutation, with the hand list first.
   - **Docs:** ADR-016 §A and §E, architecture.md.
   - The relay leg budget may need a split (e.g. data/screens, then e2e): split it in RELAY and make a mid-step stop by the rules.
3. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff 58393fd..HEAD`.
   - Flip public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 25 s, push, then `gh pr create --body-file`; about 20 s later, confirm all 10 checks.
   - Poll in bounded loops of up to 9 minutes. Merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
4. **Afterwards:** 78x2, then the 78y block (78x3, 78x4, 78y1, 78y2, 78y3). **78y3 must merge before step 34's relay deploy.**
5. **The Samsung smoke** is due in leg 285 (every 5th leg), only if the TV answers by itself.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. This handover's commit sits on `9a32c7e` on `58393fd` (= origin/main). **No PR is open**, and the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203190043_trial_no_trial` (test-only). `lablo_test` is remade by each `test:web` run. **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`;
  - `apps/web/src/generated/prisma`, regenerated with `noTrial`;
  - `dist/`, built from `d6cd05c`'s sources. No TV source changed since; 78x1b changes TV code, so run `pnpm build:tv` before any engines walk.
- **In `artifacts/`:** `mutate78x1a.py` with its `-out/` folder, `mutate78x1a-web.log`, `mutate78x1a-data.log`, `unit78x1a.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 281:**
  - lint, the root typecheck, and the typechecks of data, protocol, web and tv;
  - `pnpm test` 14,100;
  - `test:web` 373;
  - the rights-names test;
  - mutation 16/16, each kill read at its intended check;
  - CI green (after one rerun); merged.
- **Not run:** `build:tv`, e2e and text-fit locally (no TV code or words changed), and `e2e:web` (no route shape changed besides the optional field; CI's `web` job ran it green).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34, which must apply `20261203190043_trial_no_trial` with the rest.

## Gotchas and lessons
**This leg (281), saved in memory:**
- **iptv-web-backend-gotchas, "Leg 281":**
  - A new `Trial` column breaks `database.web.test.ts`'s column list and `licence.web.test.ts`'s first-check `toStrictEqual`.
  - Never overload `lockFrom`: a stored date is returned as is, so the TV locks before a rule's `from`.
  - A `lock: false` rule takes no `from`.
  - `appFields` reaches every token route.
- **iptv-ci-media-ffmpeg-apt, "Leg 281":**
  - `e2e/phone-remote-api.spec.ts:254`'s latency race (`ack` stamped before `sent`: two contexts' clocks).
  - `verify (e2e 2/2)` cut by its 25-min cap after a 5m44s Playwright install.
  - Both passed on one `gh run rerun <run> --failed`. Read step times before suspecting the change.
- **Not in memory (this step only):**
  - **The data layer's `trial`/`declined` are optional on purpose:** main needs only to pass `declined`.
  - **`readKeptMaster` refuses a record whose `trial` isn't a boolean,** so the TV chooses a new key.
  - **`run()` works out `trial` for a choice it couldn't keep** from what it would have chosen.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script (Omar 2026-12-03). Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd** for later calls (it happened this leg): use absolute paths, `git -C` and `pnpm --dir`.
- **main.js (Tizen) has 7.5 KB of headroom:** keep new screens in lazy files. The consent screen's words are in main's catalog (en.ts), so a sentence there costs main.js bytes: measure after `build:tv`.
- **Two lazy files can't import one module** (a shared chunk): `LAZY_COPIES`.
- **`|` in a vitest `-t` filter inside `cmd /c`** skips every test: use one plain word.
- **A new `-api` spec goes in two lists:** `playwright.web.config.ts`'s `tv` testMatch and `playwright.config.ts`'s `chromium` testIgnore. The next front block is `10.241.x.y`.
- **A switch the committed config must not carry** goes in the tests' own signed configs.
- **An `expect.poll` on a lazy file's real import needs `{ timeout }`.** Rerun a failing file alone before calling a full-suite failure real.
- **The text-fit walk fails at XX:59:** rerun after the hour.
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the media installs, and now the phone-remote latency race.
  - No suite after 2-3 minutes: check githubstatus.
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
  - **Never call Paymentwall's API with keys**, its test keys included.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:** nothing before step 34. A deploy, a production migration, a store submission, a Cloudflare action and a production data write each need Omar's one-word OK.
- **TVs:**
  - Only the Samsung smoke every 5th leg (next: 285), when the TV answers by itself.
  - Never ask Omar to act at a TV; mute Lablo after launch.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md):
- §2: the answers waiting, including **78x1's no-ID question** (a platform that gives no ID: treat it like "Not now"?). The build keeps such a TV's trial until he answers.
- §1: the parallel track.
- §3: counsel. 78x1b adds the consent screen's no-trial sentence there.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
