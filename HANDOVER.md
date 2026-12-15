# Lablo IPTV: relay leg 621 opening prompt (written 2026-12-15 by leg 620)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- PR #52 (96r) merged and checked live; 96r is ticked.
- **PR #53 (96s) is open and armed** at `49b8f6d2`; the repo is public until the watcher merges it. `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120` shows its state (its checks had just started when this was written).
- One local commit is not pushed: leg 620's handover. The tree is clean.
- The plan was archived this leg (391 to 232 KB): the finished parts of 94 and 96 are in `docs/relay-archive/step-94-finished-parts.md` and `step-96-finished-parts.md`.

## Next
1. **When the notice for PR #53 comes:**
   - Merged: `git -C <wt> fetch`, merge `origin/main` into the branch, check that the repo is private, Vercel's status on the merge commit is green and https://lablo.net/v1/health answers 200. **This one changes the phone's pages**, so also check that production serves the new words: the two strings `remote.helperFull` and `helper.tvs.forgetBody` say "Settings › Family helpers" (look for "Family helpers" in the scripts that `https://lablo.net/h` loads; they were not looked at before the merge, so find the file first). Then tick 96s in `RELAY.md` (grep `96s`), with a progress row.
   - Failed: read the failed job's log, fix it alone, scan, flip public, push, arm again with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **96t: a simpler Prayer times page (G5).** Spec: `docs/design/ux-pass.md` lines 833-852. Nothing is built. Until PR #53 merges, its work stays uncommitted. Read:
   - `apps/tv/src/settings/prayer-page.ts` lines 60-135 (the rows, the choices, `prayerValueEnds`) and from 300 (the edits, the keys, `openPrayer`); `PrayerPage.tsx` lines 50-240.
   - `apps/tv/src/cities/city-picker.ts` (242 lines) and `city-book.ts` (205 lines) for the country's top cities; `settings-state.ts`, `SETTINGS_SCREENS`, for the sub-page's screen id.
   - Pins to move: `prayer-page.test.ts`, `prayer-view.test.ts`, `e2e/prayer-settings.spec.ts`, `test/engines-onboarding.test.ts` (grep `prayer`), the walk in `e2e/text-fit.spec.ts`.
   - `alertAll` needs an entry in `prayerValueEnds`: "Mixed" is at neither end, and LEFT, RIGHT or OK from it must do what the spec says without ever writing "Mixed". A test there compares the ends with what the keys really do, every row and value: add the new row to it.
   - New one-line texts: under 1,700 px at 35 px in French and Spanish. `node <wt>/artifacts/84f-tools/measure.mjs <wt> <input.json>` measures them, so the text-fit walks don't have to find it.
3. Then 96u: a PIN for adult profiles (F2), in the same spec.

## Sizes (Tizen, at 96s)
- main.js 489.2 of 500 KB. **settings.js 190.2 of 200 KB**: 96s added 3 KB, and 96t is estimated at 2 KB. Check it after 96t; if it passes about 195 KB, plan a split (a lazy file for one page, as search.js in 96r0) before 96u.
- The query worker 149.7 of 150 KB.

## Omar's press-these-keys (still to give him)
- **(96s)** `pnpm dev`, then Settings:
  1. "Player": on "Subtitles" press RIGHT to the last value: an arrow on each side, the right one pale at the end. In Arabic it is mirrored.
  2. "Parental control" with a PIN set: on "Lock adult groups" LEFT asks the PIN, then turns it off.
  3. "Backup": LEFT on the switch asks before "Off".
  4. "Reminders" with none: OK on "Open the guide" opens the guide; Back lands on the channels.
  5. "Family helpers" with none: OK opens "Phone remote"; Back returns to the page.
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p) `git -C <wt> show a4b57a11:HANDOVER.md`, the same section.
- (96q1, 96q2) `git -C <wt> show 3bb0b517:HANDOVER.md`, the same section.
- (96r0, 96r1) `git -C <wt> show f13003bb:HANDOVER.md`, the same section.
- (96r2) `git -C <wt> show 11f2dd24:HANDOVER.md`, the same section.

## The 3 riskiest changes in PR #53
- LEFT and RIGHT on Parental's and Backup's switches now change them (before, only OK did). The PIN and the "Off" question still come first.
- "Open the guide" closes Settings (and Home) by the Guide key's own way.
- The phone pages' two strings change on lablo.net at the merge. A TV on an older build still says "Trusted phones" until it updates.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: the list in `git -C <wt> show 10a1c3b7:HANDOVER.md` ("Native reviews"), with these reworded in leg 620: French `helpers.openRemote` ("Ouvrir la télécommande") and `groups.intro`, Spanish `groups.intro` and `viewers.intro`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
