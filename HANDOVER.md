# Lablo IPTV: relay leg 627 opening prompt (written 2026-12-15 by leg 626)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project` (public while PR #55's CI runs; the watcher makes it private after).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #55 is open and armed** at `37b684c4`: all of 96u (a PIN for adult profiles), 13 commits. The tree is clean. Only this handover's commit is local; don't push it while the PR is open.
- **When its notice arrives:**
  - Merged: merge `origin/main` into the branch, check the repo is private, Vercel green and `https://lablo.net/v1/health` 200, then tick 96u (`RELAY.md` 1256) with the PR and merge commit, as 96t's "Merged and live" line does. It changes the TV app only, so there is nothing else to see live. Give Omar 96u's press-these-keys and the decision below.
  - Failed: read the job's log, fix, scan, flip public, push, arm again (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).

## Next
1. **96v** (a kids profile in one flow, "+ Add" on Who's watching; F1 and F4): `docs/design/ux-pass.md` 861-915, `RELAY.md` 1282. Keep it uncommitted until PR #55 is merged. What 96u changed for it:
   - The picker's root has a second zone, `WHO_FORGOT`, under the tiles (`apps/tv/src/startup/who.ts`, `zones` and `loadCheck`; drawn by `WhoTilesForgot` in `WhoApp.tsx`).
   - The worker refuses a `viewer` edit from a kids session (`query-service.ts`, `editProfile`'s `KIDS_EDITS` line). So "+ Add" from the picker needs the PIN and an adult's session, or a `proven` of its own. Only `setPin` takes `proven` now, and a test pins that no handler lets an edit say it (`query-kids.test.ts`, "keeps a new PIN once the login check proved an adult").
   - The first kids profile turns the start's question on for every adult (`asksAtStart`), so the flow's end is the moment to say it; Profiles' line `viewers.introPin` already does.
   - Profiles' start again on one ↔ several goes to `?chosen=1` (`chosenUrl`), so the adult who just made the profile isn't asked.
2. Then 96w to 96z, `RELAY.md` 1283-1286.

## What leg 626 checked, and what it didn't
- Green: `verify:engines --self-test` (44 runs), lint, typecheck, the whole `pnpm test` (622 files), e2e who, who-switch, viewers-page, parental-settings, kids (24), parental-login, `sync-tvs-api` 81g4. Mutants 126 of 126 (`<rd>/mutants-96u.py`).
- Not run: `text-fit.spec.ts`, any TV. French and Spanish `pinCheck.noneStart` were not drawn.
- No test: main's retry every 3 s when startup.js isn't loaded and the worker fails too.

## A decision in 96u (tell Omar when it ships)
- While nothing on the TV can play (no source with its login or link, and no stored channels), an adult's start asks no PIN, as before 96u. Without that, a parent who forgot the PIN and whose backup has no logins could never get back in. Choosing a new PIN freely there was refused, because it would sync to the home's other TVs.

## Sizes (Tizen)
- main.js 489.6 of 500 KB; settings.js 192.7 of 200 KB (past about 195 KB, plan a split); startup.js 28.8; the query worker 148.7 of 150 KB.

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
