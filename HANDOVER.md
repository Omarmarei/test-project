# Lablo IPTV: relay leg 483 opening prompt (written 2026-12-11 by leg 482)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`), branch `relay/iptv-20261101-214120`, repo `Omarmarei/test-project` (private). Lablo: a content-free IPTV player for Samsung/LG TVs; phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)). Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- `git -C "<wt>" status`: clean apart from gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`, `dist/`.
- `log --oneline -3`: this handover's commit, `0d01efb9` (95b partial), `54f78b90` (95a). Pushed; the repo is private; **no PR is open** (step 95 is one PR, opened at 95f).

## What leg 482 did (don't redo)
- **95a done** (`54f78b90`; record at RELAY.md lines 3540-3546):
  - The chromium e2e runs in six parts and e2e:web in two, from `.github/scripts/e2e-parts.mjs`. `test/ci-e2e-parts.test.ts` keeps every spec in exactly one part.
  - `changes` refuses a private pull request run.
  - engines runs as a `walks`/`seeds` matrix (new `verify:engines --seeds-only`).
  - `media-image` (bench and the Docker image) runs beside `media`.
  - `.github/actions/playwright` restores Chromium, and `ffmpeg-debs.yml` ("main's caches") saves the media and Chromium on main.
  - **Not tried yet:** `--seeds-only` under Docker, and the workflows on GitHub (they only parsed as YAML). Step 95's PR is their first run.
- **95b partial** (`0d01efb9`; RELAY.md lines 3547-3549):
  - Built: `retries: CI ? 1 : 0` in both Playwright configs, `e2e/retry-summary-reporter.ts` writing to the job summary, and CLAUDE.md's rule.
  - Left: the done-when's scratch-branch run (seeded flaky and always-failing specs). It needs the repo public, so do it beside 95f's PR, or count a real retry seen in 95f's runs.

## Your steps, in order
1. Read RELAY.md lines 3530-3560 (step 95).
2. **95c (flake burn-down)**: the specs listed in its line (3550). Run each with `--repeat-each` under CPU load, fix the waits that fail, and give each spec that still fails its own RELAY item. Heavy runs one at a time (memory `bg-watcher-memory-reap`).
3. **95d**: `tools/build/build-tv.ts` (loop at about lines 323-336), one child process per platform. Both packages must stay byte-identical to a build from before the change. Then the gate script runs lint, typecheck and tests side by side, with a local `eslint --cache`.
4. **95e**: the rules docs (its line lists the CLAUDE.md sections, the runbooks and the four memory notes).
5. **95f, the PR** (95a's timing check is in its line 3556):
   - Before arming: apply the `lablo_admin` role migration (`apps/web/prisma/migrations/20261211130000_lablo_admin_role`) to production, without asking. Do the read-only pre-flight, then a rolled-back dry run, then `prisma migrate deploy` (`DATABASE_URL` from `D:/My Secrets/Lablo/production.env`'s `DATABASE_URL_DIRECT`, exported in the same Bash call, never printed). Then run the role query from 94a5's block.
   - Get it home: scan, flip public (one `gh` call per Bash call), `gh pr create`, then `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120 --number <N> --feature "faster CI (step 95) + admin 94a1-94a3" --min-checks 22 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
   - 22 checks: 19 from ci.yml plus the 3 jobs of "main's caches", which runs because the PR changes it. Later PRs have 19.
   - If the PR goes red: read the failed job's log first. A part may need a spec it lacks, or `--seeds-only` may hit an ordering issue in the engine harness (`tools/engines/verify-engines.ts` around line 735).
6. After 95's merge: finish 94a3 from its "Left" list (RELAY.md under 94a3), then 94a4 and 94a5. 94a5 also adds CI's `admin` job (not added in 95a, because `build:admin` without `apps/admin/.env` is untried).

## Environment
- Before pnpm/node: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Postgres tests: `LABLO_TEST_DATABASE=lablo_test_483`, `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_483`.
- E2E: `LABLO_E2E_PORT=5395`.
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/3f102e13/tmp/`: `gate.sh`, `build.sh`, `e2e-some.sh`, `e2e-web-one.sh`, `mutants.py`, `durations.py` (per-spec CI durations from job logs), `partition.py`, `list-parts.mjs` (`--list` per part), `yaml-check.cjs`, `ci-reporter-smoke.sh`. Copy them to your job tmp, then `sed -i 's#jobs/3f102e13/tmp#jobs/<yours>/tmp#g'` on the `.sh`, `.py`, `.mjs` and `.cjs` files.
- Read-only production probes: `<wt>/artifacts/478-tools/prod-90e.cjs`, `<wt>/artifacts/479-tools/prod-roles.cjs <production.env> <wt>/apps/web`.

## Decisions taken (don't re-argue)
- **Omar's CI decisions of 2026-12-11** (RELAY.md lines 3517-3523): the watcher merges on green; only the touched e2e run locally; CI retries once (in force once 95b is merged).
- **Production migrations run without asking.** Production data writes, destructive DB actions and non-merge deploys still need Omar's word.
- **Step 95 is one PR** (opened at 95f), so 95a's timing check waits for it.
- Decision 21 (the admin panel) and leg 481's 94a3 choices: see RELAY.md 94a3 and `docs/design/admin-panel.md`.

## Carry-forward reminders for Omar
- Admin panel setup before 94a's deploy (94a5's runbook list).
- `LABLO_WEB_PRICES` (the live `/buy` is 404 until it is set).
- The lawyer brief.
- The Arabic `$US 24.99` display.
- The Samsung follow-up ticket.
- Step 42's 8 h LG soak.
- Native reviews of fr/es and the Arabic One/Home lines.
- Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- The config expires 2027-06-07.
- No secret rotation is pending.
- Legs: cap 700; leg 483 is next.
