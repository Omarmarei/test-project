# Lablo IPTV: relay leg 559 opening prompt (written 2026-12-13 by leg 558)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `b257a9e6` (leg 558's 96d note) → `d5dd2347` (leg 557's handover) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/` (copies in `<wt>/artifacts/558/`): `96a.patch`, `96b.patch`, `96ab.patch`, `96c.patch`, `96abc.patch`, **`96d.patch` (96d so far, over 96abc; 61 files)** and **`96abcd.patch` (all four, 171 files)**. None touches PR C's files.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): finish 96d, parked
- `git -C <wt> apply` **`96abcd.patch`**.
- RELAY: grep `Leg 558 (partial, parked again)` (under 96d): done, and **"Left, in order"**: (b) the e2e:web specs touched (12 `licence-*-api`, `phone-remote-api` (Larger text now via Appearance, ×2), `sync-tvs-api`, `backup-logins(-xa)`, `helper-/relay-no-plaintext`; needs `pnpm web:db` + `web:stand-ins`, or leave them to CI's `web` job), (c) mutants: script `<wt>/artifacts/558/mutants.py`, `python -I <it> "<wt>" "<log dir>"` (8 mutants M1-M8, a control per group; read which check failed), (d) `verify:engines --self-test` (`SETTINGS_PRAYER` 12 assumes Licence on top in the built app's trial; 11 if it lands wrong), (e) text-fit en/ar both sizes, look at the screenshots. Then tick 96d with a log row.
- Re-park with `<wt>/artifacts/558/park.sh` (copy it to your job's tmp and set `OUT` to it; it builds `96d.patch` over 96abc and `96abcd.patch`, checks tree A against the parked 96abc). Copy both to the run folder and `artifacts/<leg>/`, `git apply -R 96abcd.patch`, commit only RELAY.md.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then one PR each, in order, from the parked patches (each: `git apply`, re-run lint, typecheck, `pnpm test`, `build:tv` on the new main, commit with the message under its RELAY step's "**Next:**", PR, engines job runs): 96a, then 96b, then 96c, then 96d once finished.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions; native reviews (96c's Arabic in RELAY row 556, 96d's in rows 557 and 558).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 558's notes
- settings.js is 178.8 of 200 KB (89%) with 96abcd: the next Settings change may need code moved out.
- The settings list renders only while `focus.screen === 'settings'`, so an e2e can read `data-items` only once back on the list: `goSettingsRow(remote, 'BACK'|'OK', id)` presses, then reads it.
- The rows moved, so a spec that steps DOWN/UP between neighbours breaks silently in review: grep `go('(DOWN|UP)', settingsRow(` after any order change (about, help, telemetry were caught that way).
