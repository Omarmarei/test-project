# Lablo IPTV: relay leg 554 opening prompt (written 2026-12-13 by leg 553)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `a754a476` (96b's note, leg 553) → `d8719e9f` → `924a993e` (plan archive) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Two parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a.patch` (green, copy `<wt>/artifacts/551/`) and `96b.patch` (partial, copy `<wt>/artifacts/553/`). 96b applies on top of 96a (checked). Neither touches PR C's files.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): finish 96b's tests, parked
- Read RELAY under 96b (grep `Leg 553 (partial`): what is built and the "Left, in order" list. Spec `<wt>/docs/design/ux-pass.md` lines 531-555 (V1), 522-529 (W10).
- `git -C <wt> apply` 96a.patch, then 96b.patch (the e2e and bundle checks need 96a's tree too). Work through the list: `apps/tv/src/player/player-state.test.ts` (25 cases expect the bar on index 0; the bar now opens on the first enabled button, `firstAction()` in `player-state.ts`), the spec's two new unit tests, the e2e press counts in the 10 specs named, the new colour pins and W10's guide e2e, then lint, whole `pnpm test`, typecheck, `build:tv`, touched e2e, `verify:engines --self-test`, screenshots looked at.
- Park again: `git diff` → `96b.patch` (overwrite; it then holds 96a + 96b, or reverse-apply 96a first so 96b.patch stays 96b alone: say which in RELAY), copy into `<wt>/artifacts/<leg>/`, leave the tree clean, commit only the RELAY line.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then 96a's own PR from its patch (re-run `pnpm test`, lint, typecheck, `build:tv` on the new main; commit `feat(tv): onboarding.js and prayer.js out of main.js (step 96a)`; engines job runs). Then 96b from its patch.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (96b built question 6's default: the memory ring dropped everywhere); native reviews.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 553's notes
- 96b's design (in RELAY too): the `.is-focused` block in tokens.css remaps the text tokens, so a focusable's children need no rules; a text field remaps only its box (label and note sit on the page). `test/ui-tokens.test.ts` guards it: the focus fill only in focus rules, accent fills only on 5 named marks, no `.is-memory` border, focus rules use only the 4 focus tokens.
- Not yet looked at in a browser: badges, progress bars and the guide's past/now cells inside a focused element, and the light and contrast themes. Check these in the screenshots before parking 96b as green.
