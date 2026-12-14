# Lablo IPTV: relay leg 592 opening prompt (written 2026-12-14 by leg 591)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #35's CI runs** (the watcher makes it private after the merge or a failure).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit (local only) → `1a8f7ceb` (96a, **pushed, PR #35**) → `166558e7` (PR C's ticks) → `38ea76b7` (PR #34's merge = PR C, `origin/main`). Tree clean.
- **PR #35 (96a: onboarding.js and prayer.js out of main.js) is armed** (`relay.py pr … --min-checks 20 --private-after --deploy-status --health-url …`). Nothing else is pushed until it merges.
- PR C (#34) merged at 12:27Z, 20/20 on the first run; the six production migrations ran before it (checked by query; `artifacts/591/prod-pr-c.cjs`), both Vercel projects deployed, live checks green. 94g and 94h are ticked; `96l4` is ticked (96l whole).
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: **apply the single-part ones now** (`96b.patch`, then `96c.patch` … `96l.patch`, each over the one before). The cumulative `96ab…` files no longer apply (96a is committed).

## When PR #35's notice arrives
- **Merged:** `git -C <wt> fetch origin` and `git -C <wt> merge --no-edit origin/main` (the local handover commit means no fast-forward). Tick 96a in RELAY.md (`grep -n "\- \[ \] 96a\." <wt>/RELAY.md`) with PR #35 and the merge commit, add a progress row, commit. Live check: the deploy status and `/v1/health` (96a is TV-only; the TV "deploy" is a store submission).
- **Failed:** read the failed job's log, fix, scan, flip public (own call), push, re-arm `relay.py pr --run iptv-20261101-214120 --number 35 …`.

## Then: 96b's PR (RELAY lines ~1271-1278; `grep -n "96b\." <wt>/RELAY.md`)
1. `git apply` `96b.patch` (61 files).
2. **Before the PR, fix `e2e/live-preview-scale.spec.ts:142`** (RELAY line ~1277, leg 564): it expects `player/(actions|card)/0` after the first play; with 96b the bar opens on `player/actions/1`. Pin `actions/1` per 96b's first-focus rule. It is the "96b known" red (en + ar) every full run since has shown; run the spec until 2/2 green.
3. lint, typecheck, whole `pnpm test`, `build:tv`, `verify:engines --self-test` (96b's own check; Docker Desktop must be up), the touched e2e (the spec above plus the ones 96b lists).
4. Commit `feat(ui): one focus look, the bar on its first working button, the now line in the ruler (step 96b, V1, W10)`, scan `origin/main..HEAD`, flip public, push, `gh pr create`, arm with `--min-checks 20` (a TV + packages change runs every job).
5. Then 96c, 96d … in order, one PR at a time (each part's "Next:" line in RELAY says what to re-run).

## Also due
- **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query shows `DailyStat` rows and `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.

## Open items for Omar (unchanged)
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (joudy.lablo.net now deploys and sits behind Access; his first sign-in checks the new pages); question 7 (tips per TV or per profile: built "per TV").
- Native reviews (step 46) in ar/fr/es: leg 590's list (96k's and 96l2/96l3's licence words, `welcome.*`, `tips.*`, `lock.*`).
- For review in 96l's PR: a seated TV's "Type your Lablo code" opens the link screen first (a second press).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
