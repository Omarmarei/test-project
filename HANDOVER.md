# Lablo IPTV: relay leg 545 opening prompt (written 2026-12-13 by leg 544)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `39b625b6` (94h1) → `f32c7a58` (archive) → `a36939b7` (leg 543's handover) → `e6998638` (94g4) → … → `ada1948a` (PR #33's merge = `origin/main`).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## First: PR C (step 94g4's note in `<wt>/RELAY.md`, grep `94g4. Takedown`)
1. **Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily deploy limit). If earlier, build 94h2 and commit it when green (it rides in PR C too).
2. PR C = everything after `ada1948a`: 94g1-94g4, **94h1** (and any later green 94h part), docs. All local checks green as of `39b625b6`. Open it the project's way (secrets scan, range form `origin/main..HEAD`; flip public alone; `gh pr create`, the text lists 94h1; `relay.py pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
3. Before the merge, three production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload` + `20261219100000_takedown`; admin `20261218100000_config_draft` (`bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`).
4. After the merge: the live checks listed under step 94g4 (Vercel status on the merge, `/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` after 06:00 UTC, `/control` and `/takedowns` on joudy.lablo.net if set up). Tick 94g4.

## Then: 94h2-94h5
- `<wt>/RELAY.md`: grep `94h split in five` and read the five parts below it (file paths and line ranges are in each). Next is **94h2, the release tracker** (new admin-database `StoreSubmission` table + migration, `/releases`, crash rate per version across platforms).
- The optional TV items are not built (omar-checklist line added, Lablo-docs `8866be1`).

## Open items for Omar (unchanged from leg 543's list)
Vercel's daily limit; `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup; the UX pass's 9 questions; native reviews. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs capped at 700.

## Gotchas found this leg
- A French or Spanish TV test needs `await loadLanguage('fr')` first: before it, `appI18n('fr-CA').locale.language` is `'en'`.
- The query worker is at 147.6 of 150 KB after `build:tv`.
