# Lablo IPTV: relay leg 593 opening prompt (written 2026-12-14 by leg 592)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #40's CI runs** (the watcher makes it private after the merge or a failure).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit (local only) → `2356ffbb` (96f, **pushed, PR #40**) → `58e7b300` (96e's tick) → `80cd7a72` (PR #39's merge, `origin/main`). Tree clean.
- Leg 592 merged five PRs, each green on its first CI run: #35 (96a), #36 (96b), #37 (96c), #38 (96d), #39 (96e; lablo.net's `/p` checked live). 96a-96e are ticked with progress rows.
- **PR #40 (96f) is armed** (`relay.py pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). Nothing else is pushed until it merges.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: apply the single-part ones in order, `96g.patch` … `96l.patch`, each over the one before (checked on a temp index by leg 592). `96b.patch`, `96d.patch` and `96j.patch` were edited by leg 592 (originals `*.orig-592`); the cumulative `96ab…` files are stale.

## When PR #40's notice arrives
- **Merged:** `git -C <wt> fetch origin`, `git -C <wt> merge --no-edit origin/main` (the local handover commit means no fast-forward). Tick 96f (`grep -n "\- \[ \] 96f\." <wt>/RELAY.md`) with PR #40 and the merge commit, add a progress row, commit RELAY.md alone. Live check: the watcher's `deploy: ok` and `/v1/health` (96f is TV-only).
- **Failed:** read the failed job's log, fix, scan (`node <wt>/.github/scripts/secrets-scan.mjs origin/main..HEAD`), flip public (own call), push, re-arm `relay.py pr --run iptv-20261101-214120 --number 40 …`.

## Then, one PR at a time
1. While #40 runs: `git apply` `96g.patch` uncommitted; its **Next:** line (`grep -n "after 96f's PR is merged" <wt>/RELAY.md`) asks for lint, typecheck, `pnpm test`, `build:tv`; also run the e2e specs it touches (`git -C <wt> status --short e2e apps/web/e2e`; specs matching `-api` or under `apps/web/e2e` run with `-c playwright.web.config.ts`; Docker's web DB is up). 96g says "A Samsung smoke of the new setup [needs TV]": park that check in RELAY, don't wait on it.
2. After #40 merges and is ticked: commit 96g (the step's own commit message, from its Next line or title), rights-names test, scan, flip public, push, `gh pr create --body-file`, arm with `--min-checks 20`. Arming is refused while the previous PR is still in the watcher's `deploy` phase: wait for `deploy: ok`.
3. Then 96h, 96i … 96l the same way, each part's **Next:** line saying what to re-run. A PR that changes `apps/web` deploys lablo.net: check the live page serves the change (fetch the page, grep its `/_next/static/…` chunks for a new string).

## Also due
- **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query shows `DailyStat` rows and `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.

## Open items for Omar (unchanged)
- Questions 2, 3, 5, 6 and 7 of the UX pass are still open; leg 592 shipped their recommended options (password shown at first start, "Rename", "Profile", the file sent again; tips "per TV" comes in 96i).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net checks the new pages).
- Native reviews (step 46) in ar/fr/es: leg 590's list plus 96c's Arabic states, 96d's section headings, 96e's PIN words, 96f's `field.epg*` and `sources.rename*`.
- For review in 96l's PR: a seated TV's "Type your Lablo code" opens the link screen first (a second press).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
