# Lablo IPTV: relay leg 558 opening prompt (written 2026-12-13 by leg 557)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `8df5b884` (leg 557's 96d note) → `4634f5f9` (leg 556's handover) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/` (copies in `<wt>/artifacts/557/`): `96a.patch`, `96b.patch`, `96ab.patch`, `96c.patch`, `96abc.patch` (all three, 124 files), **`96d.patch` (96d part 1 alone, over 96abc; 20 files, unit-green)** and **`96abcd.patch` (all four, 139 files)**. None touches PR C's files.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): finish 96d, parked
- `git -C <wt> apply` **`96abcd.patch`** (96a+96b+96c+96d part 1).
- RELAY: grep `Leg 557 (partial, parked)` (two bullets under 96d): what is done, and **"Left, in order"** (1) the e2e callers, (2) the new `e2e/settings-sections.spec.ts`, (3) G6 + C14's Language check mark, (4) mutants, (5) the runs. Spec `docs/design/ux-pass.md`: G1 774-791, G6 849-860.
- Re-park the same way, as `96d.patch` (A = HEAD + `96abc.patch`) and `96abcd.patch`: leg 557's script `C:/Users/Omarm/.claude/jobs/1aaebeea/tmp/park.sh` (may be gone; method: temp index of HEAD + `apply --cached 96abc.patch` = tree A; temp index of HEAD + `add -A -- . ':!RELAY.md'` = tree B; diff A→B and HEAD→B; `test -s`; `cmp` A's diff with the parked 96abc; copy to the run folder and `artifacts/<leg>/`; `git apply -R 96abcd.patch`; commit only RELAY.md).

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then one PR each, in order, from the parked patches (each: `git apply`, re-run lint, typecheck, `pnpm test`, `build:tv` on the new main, commit with the message under its RELAY step's "**Next:**", PR, engines job runs): 96a, then 96b, then 96c, then 96d once finished.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (96b built question 6's default; 96d builds question 5's "Profile": en/ar done in part 1); native reviews (96c's Arabic in RELAY row 556, 96d's in row 557).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 557's notes
- 96d's design choices (in RELAY's note): headings drawn by the view, the focus zone stays a flat list with `visible: settingsVisible(items)` (6 in the app, 5 with one-row sections), a "sticky" heading at the window's first row, the "more" triangles beside the list (`left: 1224px`, rtlcss mirrors) because six rows with three headings leave no 10 px under them.
- `SETTINGS_PRAYER` 6 → 12 assumes the built app in the engines harness shows "Licence" on top (it counts the trial, so the header shows the countdown). If `verify:engines` lands on the wrong row, that assumption is the cause: 11 without the Licence row.
- `e2e/settings-rows.ts`'s walks now read `.settings__items[data-items]`, so `toSettingsRow`/`fromSettingsRow` need the settings list on screen; sync `settingsRow(id, rows)` defaults to `SETTINGS_SHOWN` (no Licence, one viewer).
