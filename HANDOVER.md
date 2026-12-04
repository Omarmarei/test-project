# Lablo IPTV: relay leg 286 opening prompt (written by leg 285, 2026-12-04)

You are leg 286 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it.

## Status
- **Legs 1-284** did every step up to 78x3 (merged as `bfcf626`). Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 285 (this one): 78x4 refined and about two thirds built, then a mid-step stop at the context check.** Nothing merged; no PR yet.
  - **The refinement** is written under 78x4 ("Refined in leg 285"): 5 removals per household in any 30 days (rolling); every removal counts, the caller's own too; joins don't count; support's `seat-remove` doesn't count. Past it: **409 `{error: 'conflict', until}`**, `until` = the oldest counted removal + 30 days.
  - **`2c05d7b` (server, green):**
    - `apps/web/src/server/licence.ts`: `SEAT_REMOVALS`, `seatRemovalsAt` and the cap in `removeSeat`, read under `lockHousehold`.
    - `Household.seatRemovals` (`DateTime[]`) with CHECK `Household_seatRemovals`; migration `20261204120000_household_seat_removals`, applied to the **local dev database only**.
    - CLI `pnpm licence removals-reset (--code | --household <id>) [--yes]`; every household block prints "removals in the last 30 days: N of 5[, one more from …]".
    - Protocol `seatRemoveRefusalSchema` with 4 samples.
  - **`56df268` (TV, green):**
    - `packages/data/src/licence-service.ts` reads a 409's body; a removal gives `{ok: false, failure: 'conflict', until}`, and a 409 without a readable `until` gives `status`.
    - `apps/tv/src/licence/screens/seats.ts`: `RemoveState` `capped`, an `until` signal, the dialog's zone down to 1 button, focus 0.
    - `SeatsScreens.tsx`: `removeMessage`, and "Close" alone (`licence-remove-close`).
    - `licence.removeCapped` in en-licence.ts and ar.ts.
    - Protocol `SEAT_REMOVALS_MAX` 5 and `SEAT_REMOVALS_DAYS` 30. The server's constant and the engines' stand-in (`tools/engines/src/licence-stand-in.ts`, `StandInHousehold.removals`) both use them.
  - **`fd8dcf0`:** RELAY's partial notes under 78x4 and progress-log row 285.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md, step 78x4:** grep `78x4. \*\*Cap seat changes` and read to the `78y1.` line (about 30 lines): the refinement, then "Partial in leg 285" with its **"Left, in order"** list. That list is your plan.
2. **The e2e:**
   - `e2e/licence-seats.spec.ts`: the setup (lines 1-113: `config.licence`, the `household()` helper, `rows()`), and the full-code test (from line 238). It is the model for the new test.
   - `e2e/text-fit.spec.ts`: grep `licence-remove` for the Your TVs walk.
3. **For the docs:** grep the files; don't read them whole.
   - ADR-016 §B (from line 76) and §F's removal route.
   - `docs/architecture.md`'s "Built in step 78x3", the model for a new "Built in step 78x4".
   - `docs/runbooks/licence.md`: `seat-remove` and "What support does".
   - `docs/omar-checklist.md` §2 and the step 34 migration list.
4. **Memory:**
   - iptv-web-backend-gotchas: leg 285's line under "`prisma migrate dev`", and the race tests.
   - iptv-text-fit-check, iptv-ui-test-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -4` shows this handover's commit, then `fd8dcf0`, `56df268` and `2c05d7b`, on `7fc9386`. origin/main is `bfcf626`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
   - Docker's `lablo-web-postgres-1` is up.
2. **Finish 78x4,** following the "Left, in order" list under it:
   1. **e2e** in `licence-seats.spec.ts`, en and ar. Fill the stand-in household's `removals` with 5 recent times, or make 5 real removals. A removal from Your TVs then shows the capped words with the date and `licence-remove-close`; Close goes back to the list. Run the whole spec and `licence-seats-api`.
   2. **text-fit:** add the capped dialog to the Your TVs walk and run it (en/ar × Larger text). The Arabic message is long: look at it.
   3. **Mutation:** write the list first (it's in RELAY), then run it.
   4. **Docs:** ADR-016 §B and §F, architecture.md, runbook licence.md, omar-checklist §2 (78x4's calls), and step 34's migration list.
   5. **Full checks:** `pnpm test`, `test:web`, lint, `build:tv` (sizes), then the PR routine. Tick 78x4.
3. **Then, in order:** 78y1 (Your TVs asks the parental PIN), 78y2 (Jerusalem in the city list), 78y3 (the relay's room cap). **78y3 must merge before step 34's relay deploy.**
4. **The Samsung smoke** is next due at leg 290.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`:
  - this handover's commit, on `fd8dcf0` (RELAY notes), `56df268` (TV), `2c05d7b` (server), `7fc9386` (leg 284's handover);
  - pushed to origin; **no PR open**; origin/main is `bfcf626`; the repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261204120000_household_seat_removals` (test-only). Leg 285 deleted two rows from its `_prisma_migrations` and dropped the column once, cleaning up a stray folder (see the gotchas); `migrate diff` then said "No difference detected". **Nothing is in production.**
- **Gitignored but present:**
  - `node_modules`, `apps/web/.env`, `.cache/*`;
  - `apps/web/src/generated/prisma`, regenerated for `seatRemovals`;
  - `apps/web/.next`, from leg 283: it predates 78x3 and 78x4, so run `pnpm build:web` before any `e2e:web`;
  - `dist/`, from leg 284, before 78x4: run `pnpm build:tv` before a store-build e2e;
  - `artifacts/`: leg 284's `mutate78x3*` files, plus `web78x4-red.log`, `web78x4-green.log`, `web78x4-cli.log` and `typecheck78x4.log`.
- **Nothing is running.**

## Verified vs not
- **Verified in leg 285:**
  - the new Postgres tests failed on the old code (7 red, for the right reasons), then passed;
  - `test:web` on licence-household (54 after the protocol move), licence-admin (28) and database: green;
  - `licence-cli` 27, protocol 110, licence-service 81, the seats screens and i18n 4,090, the stand-in 16;
  - typecheck, eslint on every touched file, and rights-names, all green.
- **Not run yet:**
  - the full `pnpm test` and full `test:web`;
  - e2e and text-fit;
  - mutation (the data and TV unit tests were not seen red first: mutation covers that);
  - `build:tv` and sizes;
  - CI.
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34, which must apply `20261203190043_trial_no_trial`, `20261204090000_trial_lock_country` and `20261204120000_household_seat_removals` with the rest.

## Gotchas and lessons
**This leg (285), saved in memory:**
- **`prisma migrate dev --create-only` names the folder by the UTC time now and prints nothing about it** (iptv-web-backend-gotchas). The last migrations carry later hand-picked stamps, so the new folder sorted before them, `ls | tail` missed it, and a hand-written migration deployed after it failed ("column already exists"). Write the folder by hand from `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, stamped after the last one.

**Not in memory (this step only):**
- **78x4's design calls, for omar-checklist §2:** 5 in a rolling 30 days; every removal counts, the caller's own too (leaving frees a seat for a stranger); joins don't count; support's `seat-remove` doesn't count; `removals-reset` forgets all of them.
- **The cap is read before the seat is looked up.** A capped household gets 409 even for a seat that's gone; a removal answered 404 counts nothing.
- **The licence service now reads the body of every 409** (join, purchase and voucher too). They still map to `conflict`, or `used` for vouchers, as before. Only the removal parses `until`.
- **`seats.ts` closes on index 0** in both states: Cancel when asking, Close when capped. The capped zone has 1 button, and focus moves to 0.

**Still true from earlier legs** (full lists: `git show 7fc9386:HANDOVER.md` and `git show 8e9970c:HANDOVER.md`, "Gotchas and lessons"):
- **Editing:** Edit and Write only, never a heredoc, `sed` or an inline script. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` in a Bash call moves the shell's cwd:** use absolute paths, `git -C` and `pnpm --dir`.
- **Never edit a TV source while `pnpm e2e` runs** (Vite reload).
- **Playwright flags:** write `--project=chromium`, and filter by `file:line` (a quoted `-g` under `cmd /c` finds no tests).
- **A new `-api` spec goes in both playwright lists;** the next one takes front block `10.240.x.y`.
- **`e2e:web` after a server commit needs `pnpm build:web` first.**
- **Bundle sizes:** main.js (Tizen) is 492.9 of 500 KB, settings.js 186.7 of 200, the licence worker 120.1 of 150. licence.js carries the household screens; 78x4 added one string and a little screen code there.
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the extras setBusy race, artifact-upload ECONNRESET, the media installs, the phone-remote latency race, text-fit's prayer "Alert" key press, and the XX:59 guide trap. text-fit runs about 16 minutes into e2e 2/2, so a rerun started at XX:40-45 lands on XX:59: check the clock first.
  - e2e 2/2's 25-minute cap after a slow install: `gh run rerun <run> --failed`.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`; the container's psql user is `$POSTGRES_USER` (no `postgres` role).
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
  1. Run the secrets scan on the new commits (`bfcf626..HEAD`).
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
- §2, **to add when 78x4 merges:** 78x4's calls (listed in the gotchas above).
- §2: 78x3's three calls, 78x2's "Not now" call, 78x1's no-ID question, and the other answers waiting.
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
