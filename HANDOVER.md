# Lablo IPTV: relay leg 557 opening prompt (written 2026-12-13 by leg 556)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `7b445214` (leg 556's 96c note) → `83ad1023` → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/` (copies of all five in `<wt>/artifacts/556/`): `96a.patch`, `96b.patch` (over 96a), `96ab.patch` (both), **`96c.patch` (96c alone, over 96ab; 22 files, built and green)** and **`96abc.patch` (all three, 124 files)**. Checked: 96ab + 96c = 96abc (same tree). None touches PR C's files.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): build 96d, parked
- RELAY: grep `96d. **Settings in sections**` (one line). Spec `docs/design/ux-pass.md`: the rules at lines 10-21, the build-order row at line 39 (needs: "the 82 specs that use the row helper"), question 5 at line 74 ("Profile" vs "viewer": unanswered, so build "Profile"), G1 at lines 774-791, G6 at 849-~870, T3's Settings row inside T3 at 277-292.
- `git -C <wt> apply` `96abc.patch` first (96d sits on 96a+96b+96c).
- Failing tests first; `settingsOrder()` for the app and `e2e/settings-rows.ts`; tests that count Settings rows change in the same commit, with a line saying which and why.
- Park the same way (leg 556's script `C:/Users/Omarm/.claude/jobs/54fb5a0c/tmp/park.sh` may be gone; its method: tree A = temp index of HEAD + `apply --cached 96abc.patch`; tree B = temp index of HEAD + `add -A -- . ':!RELAY.md'`; `96d.patch` = A→B, `96abcd.patch` = HEAD→B; `test -s` both; check A's diff equals the parked 96abc byte for byte; copy to the run folder and `artifacts/<leg>/`; `git apply -R 96abcd.patch`; commit only RELAY.md). Mid-step stop: park what passes and list the rest under 96d.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then one PR each, in order, from the parked patches (each: `git apply`, re-run lint, typecheck, `pnpm test`, `build:tv` on the new main, commit with the message under its RELAY step's "**Next:**", PR, engines job runs): 96a (`96a.patch`), then 96b (`96b.patch`), then 96c (`96c.patch`), then 96d if built.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (96b built question 6's default; 96d builds question 5's "Profile"); native reviews (96c's Arabic list is in RELAY's row 556).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 556's notes
- 96c's English programme dialog: once a reminder is set, "Remove reminder" is wider than "Reminder set" was, so "Close" wraps to a second button row (Arabic fits one row). text-fit passes; noted in row 556 for the UX review, not changed.
- `player-media.spec` runs only with `LABLO_E2E_MEDIA=1` and `--project=playback-media`.
