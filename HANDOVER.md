# Lablo IPTV: relay leg 617 opening prompt (written 2026-12-15 by leg 616)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`, private now.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Clean tree, no open PR. Last merged: PR #51 (96q), live.
- Local commits not pushed yet (they go up with 96r's PR): `e8d76794` (96r0), `4e42ac42` (96r1), `b2f90434` (96r2), the plan's ticks and the handovers.

## Next
1. **96r3: checks and the PR.** `RELAY.md`: grep `96r`; the mutants are under 96r0, 96r1 and 96r2 ("Left for 96r3").
   - First the two e2e checks 96r2 did not get:
     - `e2e/player.spec.ts` about :376 (the offline card, step 42a): with Help open over the card, the network returns, Help closes and the channel plays. The dev app fetches settings.js and en-settings.js from the server, so open Settings once before `setOffline(true)`.
     - `e2e/connection-check.spec.ts`: press "Send a report" in the app (`connection-report-send`), see `connection-report-code`. The stand-in for the report API is in `e2e/telemetry.spec.ts` about :714-790 (`server.diag`).
   - Then e2e tv-bundle and settings-loading (not run on 96r2), the mutants (pattern: `<rd>/mutants-96q.py`), and `pnpm verify:engines --self-test`.
   - The PR: `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
   - Where 96r2 is: `settings/help-page.ts`, `help-text.ts` (`HELP_ACTIONS`), `HelpPage.tsx`, `connection-check.ts` (`connectionButtons`, `set`, `reported`), `ConnectionPage.tsx`, `report-text.ts`; `player/player-state.ts` (grep `options.help`, `helps`); `main.tsx` (grep `openOver(topic`).
   - Sizes (Tizen): main.js 489.1 of 500 KB, settings.js 187.2 of 200 KB.
2. Then 96s (settings hints, value cues, empty pages: G2, G3, G4; the phone's catalogs change, so lablo.net deploys on the merge).

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p) `git -C <wt> show a4b57a11:HANDOVER.md`, the same section.
- (96q1, 96q2) `git -C <wt> show 3bb0b517:HANDOVER.md`, the same section.
- (96r0, 96r1) `git -C <wt> show f13003bb:HANDOVER.md`, the same section.
- (96r2) `pnpm dev`:
  - Settings › Help › "Add a playlist or a login": OK opens Sources, Back returns to the page. "A channel doesn't play" opens the connection check the same way.
  - Settings › "Check the connection" with everything well: RIGHT reaches "Send a report", then "Close".
  - A channel that fails: RIGHT twice to "Help", OK shows the error codes, Back returns to the card.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: leg 607's list, `search.recent`, `search.recentClear`, `home.more`, `home.moreFollow`, `home.morePrayer`, `home.morePhone`, `home.moreViewers`, `home.moreHide`, `home.comingLine`, `details.follow`, `details.following`, French `details.watch` ("Voir la chaîne"), `settings.helpHint`, `help.down`, `help.up`, five Help topics (`features`, `phone`, `family`, `prayer`, `licence` in `i18n/help-{ar,fr,es}.ts`) with the last line of `play` and the title and line of `codes`; and from 96r2: `help.openSources`, `help.sendReport`, `player.help`, the third line of Help's `support`, and `connection.verdict.app`, `.test`, `.ok` ("from Settings" dropped).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Done this leg
- 96r2: three Help topics have a button that does their step; the connection check sends a report on the verdicts that ask for one; the error card has "Help" (not for a kids viewer). Over the player Help has "Close" only, on purpose: the check's test stream plays on the same player.
- Found by the e2e and fixed: when "Test stream" went, the focus fell on "Send a report", so a second OK would have sent one. It goes to "Close" now.
- Green: typecheck, lint, all unit tests, `build:tv`, e2e help, connection-check, player, about, telemetry, text-fit. Help and player last ran before the focus fix, which touched only `connection-check.ts`.
