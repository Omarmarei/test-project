# Lablo IPTV: relay leg 594 opening prompt (written 2026-12-14 by leg 593)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit (local only) → `fb04bb06` (96h's tick, local) → `5030df93` (PR #42's merge, `origin/main`). Tree clean.
- Leg 593 merged three PRs, each green on its first CI run: #40 (96f), #41 (96g; lablo.net serves the new build, and the site's mark is byte-identical), #42 (96h). 96f, 96g and 96h are ticked with progress rows. 96g5 (the Samsung smoke) stays open as a `[needs TV]` sub-step.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96i.patch` … `96l.patch`, each to apply over the one before (all unchanged by leg 593; `96i.patch` applies cleanly over 96h).

## Next, one PR at a time
1. **96i** (`grep -n "Leg 593 (partial" <wt>/RELAY.md`): `git apply` `96i.patch`. Lint, typecheck, `pnpm test` and `build:tv` passed on this exact tree in leg 593 (main.js tizen 478.2/500 KB, 96%) and 23 touched e2e tests passed. Then the system stopped the run for low memory. **Left, in order, one command at a time:** chromium `e2e/tips.spec.ts` (new, 7 tests), e2e:web `backup-api`, `phone-remote-api`, `relay-no-plaintext`, `sync-tvs-api` (`-c playwright.web.config.ts`; Docker's web DB is up), `pnpm test:web`, `pnpm build:web`, `pnpm test:admin`, `pnpm build:admin`. Re-run the gates only if HEAD moved. Then commit (title from 96i's line: the tip system and "What's new", L2, L8, tips per TV), run the rights-names test, scan (`node <wt>/.github/scripts/secrets-scan.mjs origin/main..HEAD`), flip public in its own call, push, `gh pr create --body-file`, arm with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. 96i changes `apps/web` (telemetry's `tip` kind) and `apps/admin` (report page words), so lablo.net deploys on merge. Live check: the deploy, `/v1/health`, and new `/_next/static` chunks. The schema change is a comment only: no migration.
2. Then 96j, 96k, 96l the same way. Each part's **Next:** line says what to re-run (`grep -n "after 96i's PR is merged" <wt>/RELAY.md`, and so on).
3. On each merge notice: `git -C <wt> fetch origin`, `git -C <wt> merge --no-edit origin/main`, tick, add a progress row, commit RELAY.md alone.

## Also due
- **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query shows `DailyStat` rows and `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.

## Gotchas from leg 593
- main.js is at 96% of its budget after 96i (478.2/500 KB). Watch 96j-96l's build lines. If one goes over, cut a polyfill or move code to a lazy file (memory `iptv-lazy-file-shared-modules.md`).
- Leg 593 ran three PRs' checks in a row before it was reaped. Run 96i's remaining checks in the foreground or one background command at a time, and check free memory first.

## Open items for Omar (unchanged)
- Questions 2, 3, 5, 6 and 7 of the UX pass are still open. Legs 592-593 shipped their recommended options; tips "per TV" comes in 96i.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net checks the new pages).
- Native reviews (step 46) in ar/fr/es: leg 590's list plus the 96c-96f words, 96g's `done.pinNote`, `done.setPin`, `error.auth`, `loading.titleYours`, `loading.failedYours`, `done.bodyYours`, `loading.guideCount`, `loading.slow`, and 96h's `licence.chip`, `licence.chipPass`, `trialWarn.*`.
- For review in 96l's PR: on a seated TV, "Type your Lablo code" opens the link screen first, so it takes a second press.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
