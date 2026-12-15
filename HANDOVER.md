# Lablo IPTV: relay leg 625 opening prompt (written 2026-12-15 by leg 624)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project` (private now).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR is open. The tree is clean. Local commits not pushed: 96u1 (`adcaa6e3`), 96u2 (`ff33f117`), docs commits and this handover.
- **Don't open a PR yet.** 96u ships as one PR after 96u3: without "Forgot your PIN?" at the picker, a parent who forgot the PIN is locked out of the app.

## Next
1. **96u3: "Forgot your PIN?" at the picker.** The design is in `RELAY.md` lines 1269-1273. In this order:
   - **Room in the query worker first:** it is at 149.9 of 150 KB. About 1 KB is needed, and 96v needs some too. Measure its modules from the build (memory: iptv-lazy-file-shared-modules, the size probe).
   - Read `apps/tv/src/settings/pin-check.ts` 53-200 (the check needs a nav, `fileMatches` and the phone's pairing), `apps/tv/src/startup/who.ts` 76-190 (the picker's nav, its own `parental`), `apps/tv/src/startup/WhoApp.tsx` from 25, and in `main.tsx` `whoStart` and `pinLoginCheck` (about 1271; grep both). `packages/data/src/query-service.ts` 442 and 1471 is the kids session's refusal (`KIDS_EDITS`); grep `setPin` there.
   - pin-check is in settings.js (192.0 of 200 KB) and the picker is in startup.js (27.6 KB), so decide first which file carries the check at the picker.
   - It changes who can set a PIN: list every path that can (`docs/relay-archive/step-96-finished-parts.md:35` has the seven of today), guard the new one, and test each.
2. **96u4:** the mutant list first, then the mutants (96u1 to 96u3), `pnpm verify:engines --self-test`, architecture.md "Built in step 96u", the PR (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
3. Then 96v (a kids profile in one flow, F1 and F4).

## What 96u2 checked, and what it didn't
- Green: typecheck, lint, `build:tv`, and e2e who, who-switch, viewers-page, parental-settings, kids (22 tests). The whole `pnpm test` had two failures, the source probes in `test/engines-onboarding.test.ts` that pin the header's JSX line; I moved them and that file passes. The whole suite was not run again after it.
- Not run: mutants, `verify:engines`, `text-fit.spec.ts` (the new lines have their own Larger text check in `parental-settings.spec.ts`), any TV.
- `RELAY.md` 1263-1268 says what was built.

## Sizes (Tizen, with 96u2)
- main.js 491.9 of 500 KB; settings.js 192.0 of 200 KB (past about 195 KB, plan a split); startup.js 27.6; the query worker 149.9 of 150 KB; the sync worker 154.4 of 160 KB.

## Omar asked on 2026-12-15 "Remaining legs? Features?"
Answered in chat: about 15 to 18 legs and 6 features he isn't needed for (96u to 96z), 7 to 18 hours of running; then only items that need him or a TV.

## Omar's press-these-keys (still to give him)
- **(96u, once it ships)** `pnpm dev`, a home with two profiles, one of them kids, and a PIN:
  1. Start: OK on the adult's tile asks the PIN; the kids tile doesn't.
  2. The live header's last button is the circle of who is watching, in their colour. Change the colour in Settings › Profiles and go Back: the circle follows.
  3. Settings › Parental control › "Ask the PIN for adult profiles": LEFT, the PIN, "Off". The next start asks nothing.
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
- Native reviews (step 46) in ar/fr/es: the list in `git -C <wt> show 10a1c3b7:HANDOVER.md` ("Native reviews"), leg 620's rewordings (French `helpers.openRemote` and `groups.intro`, Spanish `groups.intro` and `viewers.intro`), 96t's eight new keys (`prayer.calc`, `calcHint`, `alert.mixed`, `alertOff`, `alertAll`, `alertAllHint`, `hijriAdjust.none`, `enabledHint.noCity`), and 96u2's three (`parental.adults`, `parental.adultsHint`, `viewers.introPin`).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
