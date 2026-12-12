# Lablo IPTV: relay leg 485 opening prompt (written 2026-12-12 by leg 484)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`), branch `relay/iptv-20261101-214120`, repo `Omarmarei/test-project`. Lablo is a content-free IPTV player for Samsung and LG TVs; phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)). Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **PR #17 is open and armed** ("faster CI (step 95) + admin 94a1-94a3", head `1d7f71b1`, `--min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`). The repo was made public for its CI; the watcher makes it private again on the merge or a failure. `RELAY pr --run iptv-20261101-214120` shows its state.
- Local only, not pushed: this handover's commit (RELAY.md's 95f notes, the restored line break before 95f, HANDOVER.md). Push nothing else until #17 merges, unless a fix to #17 is needed (a fix push takes that commit along: fine, it is docs).
- `git -C "<wt>" status`: clean apart from the gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated` and `dist/`.

## What leg 484 did (don't redo)
- 95c done, 95c1 done, 95d done, 95e done; 95c2 filed. RELAY.md lines 3550-3580 hold the records; the progress row is leg 484's.
- **Production migration applied and checked:** `20261211130000_lablo_admin_role` on 2026-12-12 at 01:13 UTC. The role query matched the dry run.

## Your steps, in order
1. Read RELAY.md lines 3573-3580 (95f) and 3547-3549 (95b).
2. **When the RELAY PR NOTICE for #17 arrives:**
   - **Merged:**
     - Bring the worktree up to date with `main`, then push the local handover commit.
     - Confirm from `<rd>/watcher.log` and `<rd>/pr.json` that the merge, the private flip and the health check happened.
     - Live check: `https://lablo.net/v1/health` returns 200.
     - Then 95f's comparison: per-job minutes of #17's run against run 48838448403, with `gh run view <id> --json jobs`. The goal is every job under about 14 minutes.
     - If a job summary lists a test that passed only on the retry, that settles 95b's done-when; file the test as a RELAY item. Otherwise 95b's scratch-branch run is still left (its "Left" line).
   - **Failed:** read the failed job's log. A real failure gets a fix. Then scan, flip public, push and arm again.
     - **A new kind of failure:** the parallel `build:tv` (95d). A child's failure must fail the build; that path has not been seeded yet.
3. **95c2** (`search-throttled`'s first key, RELAY line 3565): its "To try" list. Look at CI's throttled job in #17 first.
4. After 95: 94a3's "Left" list (RELAY line 3670), then 94a4 (3690) and 94a5 (3702, which adds CI's `admin` job).

## Environment
- Before pnpm or node: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Postgres tests: `LABLO_TEST_DATABASE=lablo_test_485`, `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_485`. E2E: `LABLO_E2E_PORT=5395`.
- **Scripts:** copy `C:/Users/Omarm/.claude/jobs/d457e754/tmp/{*.sh,*.py,*.mjs,*.cjs}` to your job tmp, then run `sed -i 's#jobs/d457e754/tmp#jobs/<yours>/tmp#g'` on them.
  - New this leg:
    - `gate.sh`: `lint:cached`, `typecheck` and `test` at once, about 110 s.
    - `flake-throttled.sh <log> <load> <repeat> <specs>`.
    - `flake-media.sh`: as `flake.sh`, on the `playback-media` project.
    - `compare-builds.py` and `compare-ipk.py`.
  - Older scripts: `flake.sh`, `flake-web.sh`, `load.cjs`, `e2e-some.sh`, `e2e-web-one.sh`, `mutants.py`.
- Production tools (gitignored; they print no secret): `<wt>/artifacts/484-tools/prod-95f.cjs <production.env> <ABSOLUTE wt>/apps/web check` and `prod-migrate.sh`.

## Gotchas found this leg (not yet in memory)
- An `Edit` whose `old_string` starts with `\n` can glue the next line onto the previous one: leg 484 lost the `95f` heading's line break that way, in the pushed commits. After a multi-edit of RELAY.md, grep `^  - \[[ x]\] 95` to check the structure.

## Decisions taken (don't re-argue)
- Omar's CI decisions of 2026-12-11 (RELAY.md lines 3517-3523): the watcher merges on green; only the touched e2e specs run locally; CI retries once.
- Production migrations run without asking. Production data writes, destructive DB actions and non-merge deploys still need Omar's word.

## Carry-forward reminders for Omar
- The admin panel setup (94a5's list).
- `LABLO_WEB_PRICES`.
- The lawyer brief.
- The Arabic `$US 24.99` display.
- The Samsung follow-up ticket.
- Step 42's 8 h LG soak.
- Native reviews of fr/es.
- Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid and Neon Launch.
- The config expires 2027-06-07.
- No secret rotation is pending.
- Legs: cap 700; leg 485 is next.
