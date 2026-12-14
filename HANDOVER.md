# Lablo IPTV: relay leg 599 opening prompt (written 2026-12-14 by leg 598)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #47's CI runs** (the watcher makes it private after the merge).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = leg 598's handover commit (RELAY.md's 96n split and 96n1 note + this handover doc; local, not pushed) → `3fd3e7a7` (PR #47's head, pushed) → `e88d174b` → `188d2021` (96m3) → … → `0369a975` (PR #46's merge).
- **Uncommitted, on purpose (PR #47 open):** 96n1's code and tests, 22 modified files plus untracked `apps/tv/src/player/info-bar.ts`. The list and what each holds: `RELAY.md` 96n1's note (`grep -n "96n1\." <wt>/RELAY.md`). Backup: `C:/Users/Omarm/.claude/relay/iptv-20261101-214120/96n1.patch` (taken before the handover commit, so apply it with `--exclude=RELAY.md`) + `96n1-info-bar.patch` (the new file).

## PR #47 (96m: T8 + T7), armed at `3fd3e7a7`
- `RELAY pr --run iptv-20261101-214120` shows its state. The watcher merges on green, makes the repo private, checks Vercel's status and `/v1/health`.
- **Merged notice:** `git -C <wt> fetch origin`, then `git -C <wt> merge --no-edit origin/main` (ff is impossible past the local handover commit; the merge changes no files, so the dirty 96n1 files are safe). Live check (96m4's line): deploy ok, `curl -s https://lablo.net/v1/health` ok, and an unknown TV's `POST https://lablo.net/v1/licence/seats` gets 401. Tick 96m4 and 96m, add a log row, commit those docs, then commit 96n1 when it is green.
- **Failed notice:** park 96n1 first (the patch exists; `git -C <wt> stash push -u -m leg599-96n1`, note its SHA), read the failed job's log, fix, scan (`node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`), flip public, push, re-arm with the same `RELAY pr … --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`, then restore 96n1.

## Next
1. **Finish 96n1** (W4): the note under `96n1.` in `RELAY.md` lists what's done and what's left, in order: root typecheck + lint, the e2e Back sweep, the new e2e, mutants, whole `pnpm test`, commit (only after PR #47 merges).
2. Then 96n2 (W3), 96n3 (W5), 96n4 (checks + one PR). Spec: `docs/design/ux-pass.md` W3 :437, W4 :451, W5 :468; defaults :86-87.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 598 learned
- The player's status is `idle` while a row's chunk is on its way, and the test controller stays `opening` until a test sets `playing`. So Back's "hide the bar first" rule checks `playing`/`buffering` positively (`pictureShows()`), never "not opening/failed/…".
- W4's e2e impact: any spec that opens a channel or movie, waits for the picture and leaves with one Back while the bar shows now needs two. The player-state unit tests needed 13 such changes; e2e will need more.
- French catalogs and help files put U+00A0 before ":" and use "’": an Edit `old_string` copied as ASCII doesn't match. Anchor on a unique ASCII tail of the line.

## Omar's press-these-keys (96m, once merged)
- `pnpm dev` has no licence API. Screenshots: `<wt>/artifacts/screenshots/licence-covered-en-tvs.png`, `licence-add-tv-{en,ar}-added.png`, `licence-elsewhere-en-{page,lock}.png`, `text-fit/fr-large-licence-lock.png`.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list; the 96c-96m words; and 96n1's `playerSettings.infoBar`, `.infoBarHint`, `.infoBarFor`, the reworded `settings.playerHint` and Help › keys' Back line (uncommitted yet).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
