# Lablo IPTV: relay leg 561 opening prompt (written 2026-12-13 by leg 560)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `dead4542` (leg 560's 96e note) → `b4a67fa5` (leg 559's handover) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a.patch`, `96b.patch` (over 96a), `96ab.patch`, `96c.patch` (over 96ab), `96abc.patch`, `96d.patch` (over 96abc), `96abcd.patch`, **`96e.patch` (over 96abcd, 13 files, part 1 only)** and **`96abcde.patch` (all five, 177 files)**; copies of the last two in `<wt>/artifacts/560/` with `park.sh` (adapt `OUT`, the base patch and the names). None touches PR C's files.
- 96a-96d are built and green; 96e is partial. Each stays unticked until its own PR merges (its RELAY "**Next:**" line has the commit message; 96e has none yet).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): the rest of 96e, over 96abcde
- Read RELAY: `grep -n "96e\. " <wt>/RELAY.md`, then the step's three sub-bullets (the seven PIN paths; leg 560's done part; **"Left, in order"** items 1-7, with file:line for every place: ingest `fileSample`, query `fileMatches`, engine, async `matches` in pair-state and pin-check, the NONE dialog's "Send the file from your phone again", the phone page's check purpose offering the file, tests). The spec is `<wt>/docs/design/ux-pass.md` lines 890-902 (F3).
- `git -C <wt> apply` the run folder's `96abcde.patch`, build, then park again as `96e.patch` (over `96abcd.patch`) and `96abcde.patch` with `artifacts/560/park.sh` copied to your job's tmp (base = `96abcd.patch`, tree A must equal it), copy both to the run folder and `artifacts/<leg>/`, `git apply -R`, commit only RELAY.md.
- Its checks: `verify:web` and `test:relay` (the phone page), the e2e:web `sync-tvs-api` (changed in part 1, not run yet) and `pairing-api`, chromium `parental-phone`, `build:tv` (ingest worker ≤ 150 KB, settings.js 178.9/200 KB).
- A partial is fine: park what is green, write "done / left, in order" under the step.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then one PR each, in order, from the parked patches (each: `git apply`, re-run lint, typecheck, `pnpm test`, `build:tv` on the new main, commit with the message under its RELAY step's "**Next:**", PR, engines job runs): 96a, 96b, 96c, 96d, then 96e once finished. If a patch no longer applies on the new main, `git apply --3way` (it stages: memory "git mv stages the rename").

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (question 6 decides 96e's proof; built as "send the file again" since unanswered); native reviews (96c's Arabic in RELAY row 556, 96d's in rows 557-558, 96e's ar/fr/es PIN words under the step).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 560's notes
- The dev app can always pair, so in every chromium e2e the PIN check's form offers "Use your phone" and now opens on `pin-check/actions/0`: Up to the fields, type, and Down lands on `actions/1` ("Check").
- An e2e that opens a field with the own keyboard must type (`page.keyboard.type`) before the second OK; OK twice with nothing typed leaves the editor open.
