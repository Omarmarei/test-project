# Lablo IPTV: relay leg 596 opening prompt (written 2026-12-14 by leg 595)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `bfbe0f4b` (96m1) → `ff28fc8b` (96m's split) → `dffc9a19` (leg 594's handover) → `0369a975` (PR #46's merge, `origin/main`). All local, not pushed. Tree clean.
- No PR is open, so 96m's parts are committed on the branch as each goes green; the PR opens after 96m4 (one PR for all of 96m).

## Next
1. **96m2, T8's TV side:** `grep -n "96m2\." <wt>/RELAY.md` (the split is under 96m, about lines 1328-1340; 96m1's tick has the notes for 96m2). Spec: `<wt>/docs/design/ux-pass.md` T8 :347-358; the sync words use the default at :84 ("Sources, favourites and settings").
   - Files: `apps/tv/src/licence/screens/SeatsScreens.tsx` (rows ~211-222, sync row ~224-249, `SYNC_WORDS` ~130), catalogs `apps/tv/src/i18n/en-licence.ts` :76-87, `ar.ts` :642-653, `fr.ts`, `es.ts`.
   - Tests: `apps/tv/src/licence/screens/seats.test.ts` (fixtures SELF/DEN/LOST ~60 now carry `covered: false`; sync-line cases ~863-878), e2e `licence-seats.spec.ts` (:99 selector, below), `licence-seats-api.spec.ts` :178-198, `sync-tvs-api.spec.ts` :483, text-fit's Your TVs shot.
   - Find `pnpm dev`'s seat stand-in (where the dev app answers `/v1/licence/seats`) so a covered TV shows there.
2. Then 96m3 (T7), 96m4 (the checks and the PR: `verify:web`, `verify:admin`, then `relay.py pr` per CLAUDE.md), then 96n, 96o … in order. 96o is `[waits for Omar: question 4]`: build the recommended option.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query shows `DailyStat` rows and a `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.

## Gotchas from leg 595
- `e2e/licence-seats.spec.ts:99` selects `[data-testid^="licence-tv-"]:not([data-testid="licence-tv-self"])`: a `licence-tv-covered` badge would match it too. Exclude it there (or pick another test id). `two-tvs.ts:171`'s `^licence-tv-\d+$` is fine.
- `verify:web` had one local failure in `relay-no-plaintext.spec.ts` (ar-SA: a relay log line not there yet); it passed 2/2 run alone. Nothing in 96m touches the relay. If it fails again, read it as a flake to fix (CLAUDE.md's flake rule).
- main.js tizen was 480.9/500 KB after 96l; 96m2/96m3 change licence.js only, but check the build lines.

## Omar's press-these-keys
- Nothing new to press from 96m1 (server only). 96j/96k's lists are in leg 594's handover (`docs/handover`, git history).

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list, the 96c-96l words, and 96m's new words once built.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
