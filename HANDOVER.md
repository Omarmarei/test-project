# Lablo IPTV: relay leg 287 opening prompt (written by leg 286, 2026-12-04)

You are leg 287 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-285** did every step up to 78x3 and most of 78x4. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 286 (this one): 78x4 finished and merged.** PR #320 merged as `4727732`. A household's TVs may now remove 5 TVs in any 30 days; the sixth gets 409 `{error: 'conflict', until}` and the TV says when.
  - `de864eb`: the e2e in `licence-seats.spec.ts` (en/ar) and the capped dialog in text-fit's Your TVs walk. The walk's removal dialogs moved to row 1, because row 0 is this TV.
  - `3f2fe41`: the docs (ADR-016 §B/§F, architecture.md "Built in step 78x4", runbook licence.md, omar-checklist §2 and §6).
    - `seats.ts`: removed dead code (`dialog.focus` after `update`, and its `if (dialog.open)`). It was the mutation run's one survivor.
    - `licence-household.web.test.ts`: a case with six removal times kept.
  - **Mutation** (`artifacts/mutate78x4.py`, 44 mutants written first): 43/43 killed; the one survivor was the dead code above.
  - **Checks:** `pnpm test` 14,139, `test:web` 391, typecheck, lint; `build:tv` within budget.
  - **CI:** 10/10 after one rerun of `web`. Its browser install took 7 minutes, so `e2e:web` ran into the job's 15-minute cap.
  - `e88158b`: 78x4 ticked in RELAY, progress-log row 286.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, step 78y1** (lines 3326-3329; grep `78y1. \*\*Your TVs asks`): the step, leg 255's check of the three ways into the list, and what to refine.
2. **The code** (licence.js, `apps/tv/src/licence/screens/`):
   - `seats.ts` lines 279-295: `addTv`, the model (`host.hasPin().then(pin => pin ? host.ask(go) : go())`).
   - `seats.ts` line 417: the join notice's `'see'` action, `tvs.open(readBackupCode(...))`.
   - `licence-page.ts` lines 165-172: `see: (code) => seats.tvs.open(code)`.
   - `licence-page.ts` lines 270-282: "Show the Lablo code" asking the PIN.
   - `licence-page.ts` line 318: the `'tvs'` action, `seats?.tvs.open(null)`.
3. **The tests:**
   - `apps/tv/src/licence/screens/seats.test.ts`: the `setup()` host has `hasPin: () => Promise.resolve(false)` at line 91; grep `addTv` or `asks` for the PIN tests of "Add a TV".
   - `e2e/licence-household.spec.ts`: the PIN e2e model (`PIN = '4826'`, `pinFields` and `restartWith` from `./profile-edit`, and the step from line 141 with a wrong PIN showing nothing).
4. **Memory:** iptv-ui-test-gotchas, iptv-text-fit-check, mutation-script-windows (leg 286's line), iptv-repo-public-lablo, gh-pr-checks-watch-race.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `e88158b` and `4727732` (the merge). origin/main is `4727732`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **Step 78y1:**
   1. Refine it, and write the refinement under the step:
      - which ways into Your TVs ask the PIN: Licence › "Your TVs" for sure. A full code's "See the TVs" belongs to a TV with no seat, which has typed someone's code; decide whether it asks.
      - a wrong PIN, and Back on the PIN screen;
      - where the focus returns.
   2. Write the tests first (seats.test, the page's test), then the code.
   3. e2e in en and ar, with and without a PIN. Text-fit only if a screen changes.
   4. Mutation, docs, the full checks, then the PR routine.
3. **Then 78y2** (Jerusalem in the city list) **and 78y3** (the relay's room cap). **78y3 must merge before step 34's relay deploy.**
4. **The Samsung smoke** is next due at leg 290.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `e88158b` (the RELAY tick) and `4727732` (PR #320's merge);
  - pushed to origin; **no PR open**; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals`, test-only. **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`, `apps/web/src/generated/prisma`;
  - `apps/web/.next`: built this leg, at 78x4's code;
  - `dist/`: built this leg, at 78x4's code;
  - `artifacts/`: `mutate78x4.py`, `mutate78x4-read.py` (it prints each kill's failing test), the group logs and `mutate78x4-out/`, plus the e2e, test and build logs.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 286:**
  - e2e `licence-seats` 3/3 (run again after the `seats.ts` change), `licence-seats-api` + `licence-household-api` 4/4, and text-fit 4/4;
  - the capped screenshots in en and ar, normal and Larger text: the 40-character label wraps to two lines in Arabic and fits;
  - mutation 43/43, every kill read at its intended test;
  - the full `pnpm test`, the full `test:web`, typecheck, lint and `build:tv`;
  - CI 10/10.
- **Not run:** nothing on a real TV this leg (the smoke is due at 290).
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. Its list of migrations still to apply is now in omar-checklist §6: `20261203190043_trial_no_trial`, `20261204090000_trial_lock_country` and `20261204120000_household_seat_removals`.

## Gotchas and lessons
**This leg (286), saved in memory** (mutation-script-windows, leg 286's line):
- **A zod/mini mutant written `epochMs.optional()` "killed" with no test run** (`TypeError: epochMs.optional is not a function`, `Tests no tests`). zod/mini has no methods: write `z.optional(epochMs)`. A kill without "N failed" is a load error until shown otherwise.
- **`screen.update(zone)` already clamps the focus** into the new count and does nothing on a closed screen (`packages/ui/src/focus/navigator.ts`). So `focus()` after `update()`, or an `if (dialog.open)` around it, is dead code.

**Not in memory (this step only):**
- **text-fit's Your TVs walk** now opens the removal dialog on row 1 and goes back up to row 0 after Close. Row 0 is this TV, which reads "Remove this TV?".
- **The stand-in's `removals`** is a mutable array on `config.licence.households.get(id)`. The e2e fill it (`unshift` older times, or `push`), then empty it with `splice(0)` so later steps can remove again.
- **CI's `web` job has a 15-minute cap.** A slow `playwright install --with-deps` (7 minutes here) ran `e2e:web` into it, and GitHub reported the job as "cancel". Read the step times with `gh api repos/Omarmarei/Lablo/actions/jobs/<job>`, then `gh run rerun <run> --failed` once the run completes.
- **While a rerun registers,** `gh pr checks` briefly says "no checks reported", and `gh run view --json jobs` can return HTTP 502. Poll `gh pr checks --json name,bucket` again after about 30 s.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Never edit a TV source while `pnpm e2e` runs** (Vite reload). **Never start an e2e or a full `pnpm test` while a mutation run edits sources.**
- **Playwright flags:** write `--project=chromium`, and filter by `file:line` (a quoted `-g` under `cmd /c` finds no tests).
- **A new `-api` spec goes in both playwright lists;** the next one takes front block `10.240.x.y`.
- **`e2e:web` after a server commit needs `pnpm build:web` first.**
- **Bundle sizes:** main.js (Tizen) is 492.9 of 500 KB, settings.js 186.7 of 200, licence.js 61.1 of 200, the licence worker 120.4 of 150. 78y1's code goes in licence.js.
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the media installs (now also `web`'s cap), the phone-remote latency race, text-fit's prayer "Alert" key press, and the XX:59 guide trap.
  - text-fit runs about 16 minutes into e2e 2/2, so a rerun started at XX:40-45 lands on XX:59: check the clock first.
  - e2e 2/2's 25-minute cap after a slow install: `gh run rerun <run> --failed`.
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
  1. Run the secrets scan on the new commits (`4727732..HEAD`).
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
- §2: **78x4's calls** (added this leg), 78x3's, 78x2's "Not now" call, 78x1's no-ID question, and the other answers waiting.
- §1: the parallel track. §3: counsel. §6: step 34's migrations to apply.

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5. Nothing new this leg.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
