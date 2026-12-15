# Lablo IPTV: relay leg 628 opening prompt (written 2026-12-15 by leg 627)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project` (private now).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **No PR is open.** PR #55 (96u, a PIN for adult profiles) is merged and live: merge commit `471eefa9`, repo private, Vercel green, health 200. `origin/main` is merged into the branch.
- Local commits not pushed: 96v's data half (`22423a73`), the plan, this handover.
- **Uncommitted on purpose: 96v's app half**, 22 modified files under `apps/tv/src` and `e2e/`, and the new `apps/tv/src/startup/name-form.ts`. A copy of all of 96v, the data half included, is `<rd>/96v.patch`. It is not committed because one e2e fails (item 1 below).

## Next: finish 96v (`RELAY.md`, grep "96v": "Built", "Left, in order")
1. **Parental control's rows don't fit with Larger text.** With a PIN and a kids profile there are six, and "Forgot your PIN?" is cut by 120 px (`e2e/parental-settings.spec.ts:415`, "fits the switch and the line on Profiles").
   - `ParentalView` (`apps/tv/src/settings/ParentalPage.tsx` 84-125) draws every row with `settingsWindow(0, rows.length)`. `PlayerSettingsPage.tsx` 150-205 is the pattern: `settingsWindow(top, count, at)` gives `from`, `to`, `height`.
   - The zone is `parental-page.ts`'s `zone(count)`: it has no `visible` yet.
   - Then commit the app half.
2. **The e2e that is missing**, en and ar, with Larger text screenshots to look at:
   - Profiles: "Add a kids profile", "Sam", a first PIN (the login check first), one group allowed, the row reads "Kids · 1 group allowed"; a restart shows Sam's tile. Steps to copy: `e2e/viewers-page.spec.ts` 268-315.
   - Parental control: "Kids profile" there and back (the focus on its row, the new rows read).
   - The picker: "+ Add", "Zed", OK starts as Zed; with a kids profile and a PIN the pad comes first. Steps to copy: `e2e/who.spec.ts` 137-170 and 258-285.
   - Run too: `parental-settings`, `parental-phone`, `parental-first-pin`, `kids`, `text-fit`, `sync-tvs-api`.
3. The mutant list, then the run (`<rd>/mutants-96u.py` is the latest script). `pnpm build:tv`, then `pnpm verify:engines --self-test`.
4. `docs/architecture.md` "Built in step 96v", then the PR: secrets scan, flip public, `gh pr create`, arm it with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
5. Then 96w to 96z, `RELAY.md` just under 96v.

## What leg 627 checked, and what it didn't
- Green with the app half in place: typecheck, lint, the whole `pnpm test` (622 files), `build:tv`; e2e `viewers-page` and `who` (13 tests), `who-switch`, `parental-login`, and `parental-settings` but for the one test above.
- Not run: the mutants, `verify:engines`, the specs listed in item 2, any TV. No screenshot was looked at.

## Decisions made in 96v (not asked; tell Omar when it ships)
- "+ Add" on the picker asks the PIN whenever the home has a PIN and a kids profile, even with "Ask the PIN for adult profiles" off, and right after an adult's own restart. The query worker checks it (`addViewer`), not only the screen.
- Choosing what a new kids profile can watch asks no PIN: the child gets no more than the adult on that page already has.

## Sizes (Tizen)
- main.js 489.7 of 500 KB; settings.js 193.1 of 200 KB (past about 195 KB, plan a split); startup.js 31.6; the query worker 149.1 of 150 KB (96w needs room there if it adds anything to it).

## Omar's press-these-keys (still to give him)
- **(96u, live in the code since PR #55)** `pnpm dev`, a home with two profiles, one of them kids, and a PIN:
  1. Start: OK on the adult's tile asks the PIN; the kids tile doesn't.
  2. DOWN from the tiles, OK on "Forgot your PIN?": type the source's login, then a new PIN twice. The tiles say "PIN changed."; the old PIN is wrong now.
  3. The live header's last button is the circle of who is watching, in their colour. Change the colour in Settings › Profiles and go Back: the circle follows.
  4. Settings › Parental control › "Ask the PIN for adult profiles": LEFT, the PIN, "Off". The next start asks nothing.
  - A decision in it: while nothing on the TV can play (no source with its login or link, and no stored channels), an adult's start asks no PIN, so a parent who forgot it and whose backup has no logins can get back in.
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
- Native reviews (step 46) in ar/fr/es: the list in `git -C <wt> show 10a1c3b7:HANDOVER.md` ("Native reviews"), leg 620's rewordings (French `helpers.openRemote` and `groups.intro`, Spanish `groups.intro` and `viewers.intro`), 96t's eight new keys (`prayer.calc`, `calcHint`, `alert.mixed`, `alertOff`, `alertAll`, `alertAllHint`, `hijriAdjust.none`, `enabledHint.noCity`), 96u2's three (`parental.adults`, `parental.adultsHint`, `viewers.introPin`), 96u3's one (`pinCheck.noneStart`), and 96v's seven (`viewers.addTile`, `addKids`, `kidsAllowed`, `kidsNone`, `allowFirst`, `parental.kids`, `kidsHint`) plus the new `tips.kids.body`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
- He asked on 2026-12-15 how many legs remain; the answer then was about 15 to 18, and 6 features he isn't needed for (96u to 96z; 96u is done).
