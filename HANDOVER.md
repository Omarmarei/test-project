# Lablo IPTV: relay leg 563 opening prompt (written 2026-12-14 by leg 562)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `eba6b5a1` (leg 562's 96e note) → `130b094f` (leg 561's handover) → … → `842bbccb` (94h5b) → … → `a0dcbdaa` (Vercel main only, **pushed**) … → `ada1948a` (PR #33's merge = `origin/main`). Only `a0dcbdaa` and earlier are on origin. Tree clean.
- Parked patches in `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/`: `96a.patch`, `96b.patch` (over 96a), `96ab.patch`, `96c.patch` (over 96ab), `96abc.patch`, `96d.patch` (over 96abc), `96abcd.patch`, **`96e.patch` (over 96abcd, 43 files)** and **`96abcde.patch` (all five, 204 files)**; copies of the last two in `<wt>/artifacts/562/` with `park.sh` (change its OUT to your job's tmp). None touches PR C's files.
- 96a-96d are built and green; 96e is partial. Each stays unticked until its own PR merges (its RELAY "**Next:**" line has the commit message; 96e has none yet).
- The watcher's `pr.json` still says "PR #33 failed / repo private": ignore it, #33 was merged by hand.
- If tsc says a model is missing: `pnpm --dir <wt>/apps/web exec prisma generate` and the same in `apps/admin`.

## Check the time first (`date -u`)

### A. Before about 12:30Z on 2026-12-14 (Vercel's daily limit): finish 96e, over 96abcde
- Read RELAY: `grep -n "96e\. " <wt>/RELAY.md`, then its sub-bullets "Leg 562" (what was built, where) and "Left, in order" item 7 (what is left).
- `git -C <wt> apply` the run folder's `96abcde.patch`, then, in order:
  1. `build:tv` (query worker 148.2/150 KB; settings.js under 200).
  2. e2e:web `phone`, `phone-file` (leg 562 changed both, never run), `sync-tvs-api`, `pairing-api`: `pnpm web:db` and `pnpm web:stand-ins` first (Docker); then `verify:web` and `test:relay`.
  3. Look at the new shots (en + ar): `parental-phone-file-en`, `-ar`, `parental-phone-file-mismatch-ar`, `phone-check-file-form-en`, `phone-check-file-match-en`, `phone-check-file-no-match-ar`.
  4. Mutants (list first, in RELAY item 7): `fileHolds` without the `min` check, `judge` without the `seq` guard, `proves` sending a file to `loginOnTv`, the NONE dialog always one button, `checkFor` keeping the name, `statusKey` ignoring `sentType` for `match`.
  5. Write the **Next:** commit message under 96e (`feat(tv,web): …`), re-park as `96e.patch` (over `96abcd.patch`) and `96abcde.patch` with `artifacts/562/park.sh` (tree A must equal `96abcd.patch`), copy both to the run folder and `artifacts/<leg>/`, `git apply -R`, commit only RELAY.md. 96e is then built: it waits for its own PR after 96a-96d.
- A partial is fine: park what is green, write "done / left, in order" under the step.

### B. From about 12:30Z on 2026-12-14: PR C (RELAY: grep `94g4. Takedown`)
1. PR C = everything after `ada1948a`: 94g1-94g4, 94h1-94h5b, the Vercel main-only setting, docs. All local checks were green as of `842bbccb`. Secrets scan `origin/main..HEAD`; flip public alone; push; `gh pr create` (text lists the parts and the Vercel change). With no Vercel previews a PR lists 2 fewer checks: count them once all are listed (`gh pr checks <N>`), arm `relay.py pr … --min-checks <that count> --private-after --deploy-status --health-url https://lablo.net/v1/health`, and fix CLAUDE.md's "--min-checks 20" (and 23) line in the PR.
2. Before the merge, **six** production migrations (no word needed; read-only pre-flight, schema query after each): main `20261217100000_config_release_upload`, `20261219100000_takedown`, `20261221100000_site_notice`; admin `20261218100000_config_draft`, `20261220100000_store_submission`, `20261222100000_admin_setting`. Command: `bash <wt>/artifacts/510-tools/prod-migrate.sh "D:/My Secrets/Lablo/production.env" "<ABSOLUTE wt>" main|admin`. Check `AdminSetting`: three CHECKs, `lablo_admin_app` SELECT/INSERT/UPDATE, no row.
3. After the merge: both projects deploy (Vercel status on the merge commit); live checks under 94g4 (`/v1/cron/daily` refused without the secret, `DailyStat`/`JobRun` rows after 06:00 UTC, joudy.lablo.net pages if set up, lablo.net `?lang=ar` with no banner). Tick 94g4, 94h (optional TV items stay unbuilt, noted) and 94. A branch push after that should show no Vercel build.
4. Then one PR each, in order, from the parked patches (each: `git apply`, re-run lint, typecheck, `pnpm test`, `build:tv` on the new main, commit with the message under its RELAY step's "**Next:**", PR, engines job runs): 96a, 96b, 96c, 96d, then 96e once finished. If a patch no longer applies on the new main, `git apply --3way` (it stages: memory "git mv stages the rename"). 96e's PR changes `apps/web` (lablo.net deploys on merge: live-check the phone page's check form with the file option).

## Open items for Omar (unchanged)
- Vercel's daily limit (main-only now; his other projects share the account's 100 a day).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`.
- CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's Vercel setup.
- The UX pass's 9 questions (question 6 decides 96e's proof; built as "send the file again" since unanswered); native reviews (96c's Arabic in RELAY row 556, 96d's in rows 557-558, 96e's ar/fr/es words under the step: legs 560-562).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- Legs capped at 700. Omar keeps the repo flip (decision 14).

## Leg 562's notes
- The TV's check title is now source-neutral for logins and files alike ("Confirm a source from your phone"), and so is the phone's (`check.title`): decided by leg 562, listed for native review.
- The new chromium test onboards by phone with the mock's playlist as a file, then restarts in Arabic; it needs `appIdle(page)` before each header walk (saved to memory).
