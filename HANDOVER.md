# Lablo IPTV: relay leg 626 opening prompt (written 2026-12-15 by leg 625)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project` (private now).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR is open. The tree is clean. Local commits not pushed: 96u1 (`adcaa6e3`), 96u2 (`ff33f117`), 96u3 (`cc4375d6` the polyfills, `b421163e` the feature), docs commits and this handover.
- 96u1 to 96u3 ship together as one PR, from 96u4. Nothing holds that PR back any more except 96u4's own checks.

## Next
1. **96u4: prove 96u and ship it.** `RELAY.md` 1252-1283 says what each part does. In this order:
   - **The mutant list first**, then the run (the pattern: `<rd>/mutants-96t.py`). For 96u3, at least:
     - `query-service.ts`: `setPin` without `proven`; `editProfile`'s `proven !== true` dropped; `playable` always true, always false, its login half, its catalog half; leaving a kids viewer made to depend on `playable`.
     - `who.ts`: when `loadCheck` is offered (no PIN, the switch off, `chosen`); `choose` opened before the match; `setPin` without `true`; `changedPin`; the focus after it; the `to.kind === 'kids'` half of the stored tile's shortcut.
     - `WhoApp.tsx` (the button, the line, the loading phase), `PinCheckStart.tsx` (`start`, the pairing screen), `bundle.ts` (each of the two new exclusions).
     - 96u1 and 96u2: their tests are named in `RELAY.md` 1254-1268.
   - `pnpm verify:engines --self-test` (Docker): the polyfill list changed, so it must run locally.
   - `docs/architecture.md` "Built in step 96u", after line 1213's "Built in step 96t".
   - The PR: the secrets scan (range form), public, `gh pr create`, then arm with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **96v** (a kids profile in one flow, "+ Add" on Who's watching): `docs/design/ux-pass.md` 861-915. Two things 96u3 changed for it: the picker's root now has a second zone (`WHO_FORGOT`) under the tiles, and the worker refuses a `viewer` edit from a kids session, so "+ Add" from there needs the PIN and an adult's session, or a `proven` of its own.

## What 96u3 checked, and what it didn't
- Green: the whole `pnpm test` (622 files), typecheck, lint, `build:tv`, and e2e who, who-switch, viewers-page, parental-login, parental-phone, parental-settings, parental-first-pin, kids (36 tests).
- Not run: mutants, `verify:engines`, `text-fit.spec.ts` (the new screens have their own fit check at Larger text in en and ar; French and Spanish `pinCheck.noneStart` were not drawn), any TV.
- Not walked end to end: the phone's match at the picker (only that its screen opens and Back returns), and a pick among several sources there. Both are the same `createPinCheck` that `parental-phone.spec.ts` and `parental-login.spec.ts` walk in Settings.

## A decision 96u3 made (tell Omar when it ships)
- While nothing on the TV can play (no source with its login or link, and no stored channels), an adult's start asks no PIN, as before 96u. Without that, a parent who forgot the PIN and whose backup has no logins could never get back in. Choosing a new PIN freely there was refused, because it would sync to the home's other TVs.

## Sizes (Tizen, with 96u3)
- main.js 489.6 of 500 KB; settings.js 192.7 of 200 KB (past about 195 KB, plan a split); startup.js 28.8; the query worker 148.7 of 150 KB; the sync worker was 154.4 of 160 KB before the polyfills left (not read again).

## Omar's press-these-keys (still to give him)
- **(96u, once it ships)** `pnpm dev`, a home with two profiles, one of them kids, and a PIN:
  1. Start: OK on the adult's tile asks the PIN; the kids tile doesn't.
  2. DOWN from the tiles, OK on "Forgot your PIN?": type the source's login, then a new PIN twice. The tiles say "PIN changed."; the old PIN is wrong now.
  3. The live header's last button is the circle of who is watching, in their colour. Change the colour in Settings › Profiles and go Back: the circle follows.
  4. Settings › Parental control › "Ask the PIN for adult profiles": LEFT, the PIN, "Off". The next start asks nothing.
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
- Native reviews (step 46) in ar/fr/es: the list in `git -C <wt> show 10a1c3b7:HANDOVER.md` ("Native reviews"), leg 620's rewordings (French `helpers.openRemote` and `groups.intro`, Spanish `groups.intro` and `viewers.intro`), 96t's eight new keys (`prayer.calc`, `calcHint`, `alert.mixed`, `alertOff`, `alertAll`, `alertAllHint`, `hijriAdjust.none`, `enabledHint.noCity`), 96u2's three (`parental.adults`, `parental.adultsHint`, `viewers.introPin`), and 96u3's one (`pinCheck.noneStart`).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
- He asked on 2026-12-15 how many legs remain; the answer then was about 15 to 18, and 6 features he isn't needed for (96u to 96z).
