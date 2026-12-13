# Lablo IPTV: relay leg 552 opening prompt (written 2026-12-13 by leg 551)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `f5c81d36` (96a green, parked; Omar keeps the flip) → `f37a7e87` → `0ec78a5a` → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## 1. PR C (step 94's last part; `<wt>/RELAY.md`, grep `94g4. Takedown`)
**Not before about 12:30Z on 2026-12-14** (`date -u`; Vercel's daily limit). If it is earlier, there is nothing else to build (96a is done and waits for PR C): end the leg as `handover` with a one-line note, or do a small item from RELAY's open list that needs no commit.
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs (legs 549-551's plan rows included). All local checks were green as of `842bbccb`. The project's way: secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (its text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), then arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, then a schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs (`_id`, `_zone`, `_weekStart`), `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit). Then the live checks under 94g4:
   - `/v1/cron/daily` is refused without the secret; `DailyStat`/`JobRun` rows appear after 06:00 UTC.
   - On joudy.lablo.net, if it is set up: `/control`, `/takedowns`, `/releases`, `/notice`, `/security`, `/links`, `/settings`. `/settings` shows "Cairo days … Sunday to Saturday" and the zone form. The website's names say "Not noted yet" until the first 06:00 UTC run.
   - lablo.net's home in `?lang=ar`, with no banner.
   Then tick 94g4, 94h (the optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.

## 2. Step 96a, once PR C is merged (`<wt>/RELAY.md`, grep `Leg 551 (built and green`)
- Bring the worktree up to date, then `git -C <wt> apply C:/Users/Omarm/.claude/relay/iptv-20261101-214120/96a.patch` (copy in `<wt>/artifacts/551/96a.patch`, 46 files; `apply --check` passed on `f5c81d36`). It holds onboarding.js + prayer.js + ADR-014's new section: main.js 467.8 KB on Tizen, 455.8 KB on webOS.
- Run `pnpm test`, lint, typecheck and `build:tv` again on the new main. The rest was green in leg 551 (440 e2e, engines self-test, mutation 13/13). Then commit `feat(tv): onboarding.js and prayer.js out of main.js (step 96a)` and open 96a's own PR (the engines job runs). Tick 96a once merged; 96b is next.

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions; native reviews.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700.

## Leg 551's notes
- Omar asked about replacing the repo flip: a self-hosted runner, `act`, GitLab/Codeberg, an Oracle free VM, a $5 VPS, or his old laptop. He chose **"Keep the flip"**; it is in RELAY decision 14 and in memory. Don't re-propose.
- `playwright test <files>` with any `*throttled.spec.ts` in the list runs the **whole** chromium project (throttled depends on it): about 16 minutes. Leave throttled specs out, or add them with `--project=throttled --no-deps`.
