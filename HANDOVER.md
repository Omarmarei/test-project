# Lablo IPTV: relay leg 624 opening prompt (written 2026-12-15 by leg 623)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project` (private now).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR is open. PR #54 (96t) is merged, live and ticked.
- The tree is clean. Local commits not pushed: `adcaa6e3` (96u1's code), two docs commits, and this handover.
- **Don't open a PR for 96u1 alone.** 96u ships as one PR after 96u2 and 96u3: without the switch a parent can't turn the PIN off, and without "Forgot your PIN?" at the picker a parent who forgot it is locked out of the app.

## Next
1. **96u2: the switch row, the line on Profiles, the header's circle.** The design, the words and the tests to change are in `RELAY.md` lines 1263-1268 (grep `96u2`). Read:
   - `apps/tv/src/settings/parental-page.ts` 46, 120-126, 185-215, 225-250, 285-325, 350-365; `ParentalPage.tsx` 30-100.
   - `apps/tv/src/startup/ViewersPage.tsx` 232-260 and `viewers-page.ts` 246-262 (`pin` is set there).
   - `apps/tv/src/live/HeaderButtons.tsx` (70 lines) and `LiveApp.tsx` 426; `main.tsx` 660-705 and 882. Home draws the same buttons.
2. **96u3: "Forgot your PIN?" at the picker.** `RELAY.md` 1269-1273. Find room in the query worker first (149.9 of 150 KB; about 1 KB, which 96v needs too). Then `apps/tv/src/settings/pin-check.ts` (the check needs a nav, `fileMatches` and the phone's pairing), `who.ts`, and `main.tsx`'s `whoStart` and `pinLoginCheck` (grep both).
   - This one changes who can set a PIN: list every path that can (step 96's archive, `docs/relay-archive/step-96-finished-parts.md:35`, has the seven of today), guard the new one, and test each.
3. **96u4:** the mutant list first, then the mutants, `pnpm verify:engines`, architecture.md "Built in step 96u", the PR (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
4. Then 96v (a kids profile in one flow, F1 and F4).

## What 96u1 checked, and what it didn't
- Green at `adcaa6e3`: typecheck, lint, the whole `pnpm test` (621 files), `build:tv`, and the e2e specs who, who-switch, viewers-page, viewer-prefs, kids, tips, themes, episode-resume, backup-logins. viewers-page had two tests changed for the new rule and passed after.
- Not run: mutants, `verify:engines`, `sync-tvs-api.spec.ts` (it has a kids profile but no PIN; CI runs it), any TV.
- In `RELAY.md` 1258-1262: the rule, every path into an adult's session with its guard, and the one place I went against the spec (Back on the pad after the TV was hidden asks again).

## Sizes (Tizen, with 96u1)
- main.js 490.8 of 500 KB; settings.js 191.5 of 200 KB (past about 195 KB, plan a split); startup.js 27.4; the query worker 149.9 of 150 KB; the sync worker 154.4 of 160 KB.

## Omar's press-these-keys (still to give him)
- **(96t)** `pnpm dev`, open `?country=SA`, then Settings › "Prayer times":
  1. With no city: OK on the city's row lists eight Saudi cities before anything is typed; DOWN and OK pick one.
  2. "Alert for all prayers": RIGHT to Notice, and each prayer's line ends with "Notice". Open Isha, put its alert on Pause, Back: the row says "Mixed".
  3. "Calculation": RIGHT on the method moves the times in the line above.
- **(96s)** `git -C <wt> show d3ce0fdd:HANDOVER.md`, section "Omar's press-these-keys"; it also lists where 96o to 96r2's are.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs). F2's two questions are built as the spec answers them: the switch on Parental control, and Back stays on the tiles.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: the list in `git -C <wt> show 10a1c3b7:HANDOVER.md` ("Native reviews"), leg 620's rewordings (French `helpers.openRemote` and `groups.intro`, Spanish `groups.intro` and `viewers.intro`), 96t's eight new keys (`prayer.calc`, `calcHint`, `alert.mixed`, `alertOff`, `alertAll`, `alertAllHint`, `hijriAdjust.none`, `enabledHint.noCity`), and 96u2's when written.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
