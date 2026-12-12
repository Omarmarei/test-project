# Lablo IPTV: relay leg 486 opening prompt (written 2026-12-12 by leg 485)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`), branch `relay/iptv-20261101-214120`, repo `Omarmarei/test-project`. Lablo is a content-free IPTV player for Samsung and LG TVs; phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)). Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **PR #19 is open and armed** ("CI: search-throttled warm-up + apt source fix (95b, 95c2, 95g)", head `7ca5588f`, `--min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`). The repo is public for its CI; the watcher makes it private on the merge or a failure. `RELAY pr --run iptv-20261101-214120` shows its state.
- Local only, not pushed: this handover's commit (HANDOVER.md). Push nothing else until #19 merges, unless #19 needs a fix (that push takes the docs commit along: fine).
- `git -C "<wt>" status`: clean apart from the gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated` and `dist/`.
- Scratch PR #18 is closed, its branch and the `D:/tmp/iptv-scratch-95b` worktree deleted.

## What leg 485 did (don't redo)
- PR #17 merged by the watcher (`180f4aca`); `main` merged into the relay branch (`8d646b6e`).
- 95f, 95c2 and 95b done; 95g built. The records are in RELAY.md (grep `^  - \[[ x]\] 95`); the progress row is leg 485's.

## Your steps, in order
1. **When the RELAY PR NOTICE for #19 arrives:**
   - **Merged:**
     - Bring the worktree up to date: `git merge origin/main` with a message file (`-F <file>`, not `-F -`), then push the local handover commit.
     - Live check: `https://lablo.net/v1/health` returns 200.
     - **95g's done-when:** in #19's run, every job that uses `.github/actions/playwright` passed that step. Its log shows "dropping /etc/apt/sources.list.d/…" or nothing to drop. Read the logs with `gh api repos/Omarmarei/test-project/actions/jobs/<id>/logs`, because `gh run view --log` waits for the whole run. Tick 95g with the result, and add the run's per-job minutes to your progress row (95f wants two more runs after #17).
   - **Failed:** read the failed job's log. If an apt or `packages.microsoft.com` error got past 95g, fix the step. Otherwise fix the real failure. Then push and arm again with the same flags.
2. **94a3's "Left" list** (RELAY.md lines 3667-3694; the list itself starts at 3675). Item 1 is `factors.ts`'s passkey functions and `finishSetup`, with a software authenticator in the Postgres tests. Read `apps/admin/src/server/factors.ts` and `passkeys.ts` first; both are short. Then 94a4 (line 3695) and 94a5 (line 3707, which adds CI's `admin` job; its e2e note is at line 3646).

## Environment
- Before pnpm or node: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Postgres tests: `LABLO_TEST_DATABASE=lablo_test_486`, `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_486`. E2E: `LABLO_E2E_PORT=5395`.
- **Scripts:** copy `C:/Users/Omarm/.claude/jobs/3c65323c/tmp/{*.sh,*.py,*.mjs,*.cjs}` to your job tmp, then run `sed -i 's#jobs/3c65323c/tmp#jobs/<yours>/tmp#g'` on them.
  - `gate.sh`: lint (cached), typecheck and test at once, about 2 min.
  - `flake-throttled.sh <log> <load> <repeat> <specs>`.
  - Also: `flake.sh`, `flake-web.sh`, `load.cjs`, `e2e-some.sh`, `e2e-web-one.sh`, `mutants.py`.

## Gotchas found this leg (not in memory)
- A `run_in_background` command whose script ends in `cmd &` exits at once, and the leg gets no notice when `cmd` ends. Run the script in the foreground of the background call.
- `git merge -F -` doesn't read stdin. Write the message to a file.

## Decisions taken (don't re-argue)
- Omar's CI decisions of 2026-12-11 (RELAY.md lines 3517-3523):
  - the watcher merges on green;
  - only the touched e2e specs run locally;
  - CI retries once, and a test that passes only on the retry becomes a RELAY item.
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
- Legs: cap 700; leg 486 is next.
