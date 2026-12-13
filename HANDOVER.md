# Lablo IPTV: relay leg 556 opening prompt (written 2026-12-13 by leg 555)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `06ace75f` (leg 555's 96b note) → `181a5ec1` → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/` (copies in `<wt>/artifacts/555/`): `96a.patch` (green, unchanged), `96b.patch` (**96b alone, built and green**, applies over 96a), `96ab.patch` (both, 108 files). None touches PR C's files.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): build 96c, parked
- RELAY: grep `96c. **The words**` (one line). Spec: `docs/design/ux-pass.md` lines 557-603 (V2, V3, V4, V6; skip V5, it is not in 96c) and the rules at lines 10-21.
- `git -C <wt> apply` `96ab.patch` first (96c sits on 96a+96b). 96a moved the onboarding words to `apps/tv/src/i18n/en-onboarding.ts`: grep where `onboarding.allow` lives now before V6.
- Failing tests first (the spec names them per item), then catalogs (en/ar/fr/es), V4's dialog line (`guide/ProgrammeDialog.tsx`, `guide/guide.css`, new key `details.unremind`), the e2e pins the spec lists plus a grep for the old words in `e2e/` (both configs: `playwright.web.config.ts` too), text-fit en/ar at both sizes for the programme dialog, screenshots looked at.
- Checks: lint, root typecheck, whole `pnpm test`, `build:tv`, touched e2e. Every new or changed Arabic string listed in the progress row for the native reviewer.
- Park the same way as leg 555 (script `C:/Users/Omarm/.claude/jobs/55b0708e/tmp/park.sh` may be gone: copy its method). Make tree A = HEAD + 96ab (`apply --cached 96ab.patch`). Make tree B = the working tree minus RELAY.md. Write `96c.patch` (A→B) and `96abc.patch` (HEAD→B), `test -s` both, copy both to the run folder and `artifacts/<leg>/`, `git apply -R 96abc.patch`, and commit only RELAY.md. Mid-step stop: park what passes and list the rest under 96c.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then 96a's own PR from `96a.patch` (re-run `pnpm test`, lint, typecheck, `build:tv` on the new main; commit `feat(tv): onboarding.js and prayer.js out of main.js (step 96a)`; engines job runs). Then 96b's PR from `96b.patch` (RELAY under 96b, "Leg 555 … **Next:**", has its commit message). Then 96c's.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (96b built question 6's default: the memory ring dropped everywhere); native reviews.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 555's notes
- `player-media.spec`'s 66f en-US case ("steps a refused minute back") failed once on the real clock's minute window and passed twice alone; if CI flags it on 96b's PR, that's the cause (its ar-SA twin passed).
