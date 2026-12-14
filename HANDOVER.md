# Lablo IPTV: relay leg 609 opening prompt (written 2026-12-15 by leg 608)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #49's CI runs** (the watcher makes it private after the merge or a failure).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- PR #49 (96o: W1, W9, W2) **re-armed at `910e1cb3`** (leg 608's CI fix: text-fit's prayer guard and Help › keys in en-XA; flags `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). Its first run failed: text-fit large ×4 (prayer time window) and help.spec en-XA (keys page overflow); both fixed and green locally.
- Then leg 608's handover commit, local only.
- **Uncommitted: step 96p1 (W6, Home's header buttons), done and green locally** (copy in `<rd>/96p1.patch`, `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`): `RELAY.md` (96p split into 96p1–96p4, 96p1 ticked with its note), `apps/tv/src/home/{home-state.ts,HomeScreen.tsx,home-state.test.ts,home-screen.test.ts}`, `apps/tv/src/live/{HeaderButtons.tsx (new),LiveApp.tsx,live-state.ts,live-state.test.ts}`, `apps/tv/src/main.tsx`, `e2e/home.spec.ts`. Keep it uncommitted until #49 merges. If #49 fails again: `git stash push -u -m 96p1 -- RELAY.md apps/tv/src/home apps/tv/src/live apps/tv/src/main.tsx e2e/home.spec.ts`, fix, scan, flip public, push, re-arm (check ARMED's sha), `git stash pop`.

## Next
1. **When the `RELAY PR NOTICE` for #49 arrives:**
   - *Merged:* `git -C <wt> fetch origin`, bring the branch up to date with `origin/main` (the uncommitted 96p1 files don't touch what #49 changed except `RELAY.md`: stash first if git refuses). Live check: Vercel's status on the merge commit and `https://lablo.net/v1/health`. Tick **96o** (`grep -n "\[ \] 96o\." <wt>/RELAY.md`) with the merge commit, plus a progress row.
   - *Failed:* read the job log with `gh api repos/Omarmarei/test-project/actions/jobs/<job id>/logs` (job ids in `gh pr checks 49` URLs), fix as above.
2. **Commit 96p1** (once #49 is merged): first run `pnpm --dir <wt> exec playwright test e2e/home.spec.ts` (the GREEN-on-Home step at the end of the first walk was added after its green run), then the whole `pnpm test` and `pnpm typecheck`; scoped `git add` of the files above; progress row for leg 608/609. Message: `feat(tv): Home's header has the live header's buttons (step 96p1, W6)`.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.
4. **96p2 (W7, search results show the number and what's on):** `grep -n "96p2" <wt>/RELAY.md`; spec `### W7` in `<wt>/docs/design/ux-pass.md` (lines 489–500). **The query worker is at 149.4 of 150 KB**: W7 adds `number` to the search RPC's channel hit; measure, and expect to move code out or find room. Then 96p3 (W8), 96p4 (checks, mutants `<rd>/mutants-96p.py` with 96p1's 19 written, the PR).

## Checks for Omar (TV; the LG didn't answer at 00:30)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Omar's press-these-keys (still to give him; add 96p1's)
- (96o) leg 607's list, `git -C <wt> show 99546983:HANDOVER.md` ("Omar's press-these-keys"): Search/Settings captions, Stream info and Sleep timer, Shift caption, Arabic live end, the live timeline + strip (`pnpm mock:media` first), the colour bars and the colour-keys strip, the guide's key line, Help › keys' two yellow lines.
- (96p1) `pnpm mock` + `pnpm dev`: header › Home; UP from the first shelf: the live header's buttons with "Live TV" where "Home" was. RIGHT to the gear, OK: Settings; Back: Home, on the gear. DOWN: the first shelf. Green on Home: the guide (Back: the channel list). In Arabic the buttons run from the right.

## Open items for Omar (unchanged)
- UX pass questions 1–9 open (§2); legs build option (a).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 607's list (unchanged; 96p1 added no words: "Live TV" is `live.title`). English Help › keys lines were shortened in leg 608 (Back, Play/Pause, Left): the ar/fr/es versions still say the longer thing, which is fine.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Gotchas found this leg (not yet elsewhere)
- Help › keys in en-XA now fits with no row to spare: 96r must not add a row there without making room.
- Help (the app's) has no Home part yet: W6's "Back from Movies opened on Home returns to Home" line went to 96r.
