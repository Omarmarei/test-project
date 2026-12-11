# Lablo IPTV: relay leg 484 opening prompt (written 2026-12-12 by leg 483)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`), branch `relay/iptv-20261101-214120`, repo `Omarmarei/test-project` (private). Lablo is a content-free IPTV player for Samsung and LG TVs; phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)). Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- `git -C "<wt>" status`: clean apart from the gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated` and `dist/`.
- `log --oneline -4`: this handover's commit, then `29260f17` (95c record), `27748dc8` (95c fixes), `e71cfb5c` (archive).
- Pushed. The repo is private. **No PR is open**: step 95 is one PR, opened at 95f.

## What leg 483 did (don't redo)
- **95c partial.** The record is at RELAY.md lines 3551-3560:
  - Six flakes fixed, each green 20/20 under load: relay-check, channel-logos, live-preview:236, sync-tvs-api:666, remote-page-api:2381, and backup-api's device per attempt.
  - Seven specs were already green as they were.
  - **A real break, fixed:** backup-api failed every run because the `lablo_admin_role` migration's name sits in `_prisma_migrations`. The seven whole-database leak scans now skip that table.
- **95c1 filed** (RELAY.md 3561): backup-api:382 showed a `#stage video` after the restore, once in 40. Its trace is kept under `<wt>/artifacts/playwright-web-results/`.

## Your steps, in order
1. Read RELAY.md lines 3550-3567 (95c to 95f).
2. **Finish 95c**, from its "Left" line (3560):
   - **text-fit's licence-check race** (`e2e/text-fit.spec.ts` lines 990-1002). The diagnosis and the fix are on line 3559: wait for the stand-in's check `requests` to grow and for `data-check` to read `checked` before changing `next`. Run that test once (ar-SA, normal text), then the 20 repeats as two `flake.sh tf 8 6 10 e2e/text-fit.spec.ts` runs of about 53 minutes each, in the background.
   - **search-throttled:** `--project=throttled --no-deps`, 1 worker. Copy `flake.sh` with the project changed.
   - **player-media:937:** `LABLO_E2E_MEDIA=1`, after `pnpm mock:media`.
   - **Before 95f's PR:** run once the e2e:web specs whose leak scan changed and that leg 483 didn't run. They are listed on line 3560.
3. **95c1** if the trace shows the source quickly; otherwise leave it open, since its RELAY item covers the done-when.
4. **95d, 95e, then 95f.** Leg 482's handover steps are unchanged:
   - **95d:** `tools/build/build-tv.ts:323-336`, one child process per platform. The packages must stay byte-identical to a build from before the change.
   - **95e:** the rules docs.
   - **95f:** the `lablo_admin` production migration first (pre-flight, a rolled-back dry run, then `migrate deploy` with `DATABASE_URL_DIRECT`, never printed, then 94a5's role query). Then the scan and the flip to public, `gh pr create`, and `relay.py pr --run iptv-20261101-214120 --number <N> --feature "faster CI (step 95) + admin 94a1-94a3" --min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
5. After 95 merges: 94a3's "Left" list, then 94a4 and 94a5 (which adds CI's `admin` job).

## Environment
- Before pnpm or node: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Postgres tests: `LABLO_TEST_DATABASE=lablo_test_484`, `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_484`. E2E: `LABLO_E2E_PORT=5395`.
- **Scripts:** copy `C:/Users/Omarm/.claude/jobs/6ec739d8/tmp/{*.sh,*.py,*.mjs,*.cjs}` to your job tmp and `sed -i 's#jobs/6ec739d8/tmp#jobs/<yours>/tmp#g'` them.
  - New this leg: `flake.sh <log> <load threads> <workers> <repeat> <specs…>` (chromium), `flake-web.sh` (e2e:web), `load.cjs` (the busy loop), `rc-loop.sh`.
  - From leg 482: `gate.sh`, `e2e-some.sh`, `e2e-web-one.sh`, `mutants.py`, `durations.py`, `list-parts.mjs`, `yaml-check.cjs`.
- Production probes (read-only): `<wt>/artifacts/478-tools/prod-90e.cjs`, `<wt>/artifacts/479-tools/prod-roles.cjs <production.env> <wt>/apps/web`.

## Gotchas found this leg (not yet in memory)
- **Run e2e:web flake repeats at 2 workers**, CI's number. At 4, copies of one test collide on the relay's per-address limits ("no room: rate", `helperEnded`); leg 483 lost 23 minutes to that.
- **A `file:line` filter goes stale after an edit above that line in the same file.** Leg 483 lost two runs this way: re-grep `^\s*test(` first, or filter by title with `-g`.
- **Watch `sync-tvs-api.spec.ts:~983` (80h4):** it has the same `pushedAfter` race that 666 had.
- **Watch remote-page-api's four other `Tv.open` calls:** they still use 127.0.0.1's shared limit of 10 opens a minute.

## Decisions taken (don't re-argue)
- Omar's CI decisions of 2026-12-11 (RELAY.md lines 3517-3523): the watcher merges on green; only the touched e2e specs run locally; CI retries once.
- Production migrations run without asking. Production data writes, destructive DB actions and non-merge deploys still need Omar's word.
- Step 95 is one PR.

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
- Legs: cap 700; leg 484 is next.
