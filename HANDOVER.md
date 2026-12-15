# Lablo IPTV: relay leg 616 opening prompt (written 2026-12-15 by leg 615)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`, private now.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Clean tree, no open PR. PR #51 (96q) merged as `d7e7b6e9` and checked live (Vercel green, health 200, repo private).
- Local commits not pushed yet (they go up with 96r's PR): `e8d76794` (96r0, search.js), `4e42ac42` (96r1, Help's ten topics), the plan's tick and this handover. `<rd>/96r0.patch` is used up.

## Next
1. **96r2** (L4, the buttons that do the step). `RELAY.md`: grep `96r`, read the map (the `openHelp` lines) and 96r1's "For 96r2" line. Spec: `docs/design/ux-pass.md` lines 657-669. Where things are now:
   - Help: `apps/tv/src/settings/help-page.ts` (`openTopic`, the `actions` zone, count 1), `HelpPage.tsx` (`HelpTopicView`: "Close", then the `help-turn` line), `help-text.ts` (`HelpTopicText`; `action?` goes there).
   - Settings: `settings-state.ts:352` `choose(item, row?)` is what the buttons call (`openItem`, :405, would stack a second Settings list); the help page is made at about :270, with `report` and `connection` in reach.
   - Connection page: `connection-check.ts:243` `actionsCount`, used at :313, :384, :469.
   - Player's error card: `player-state.ts:716` `cardZone`, :1064, :1391, and `onSelect` about :2273 (any index but 0 closes today). Over the player: `settings/settings.ts:33` (`EDIT_SCREENS` only), painted at `LiveApp.tsx` about :300. No Help button for a kids viewer.
   - The topic for a failure is now `codes` (or `play` for `NET-OFFLINE`).
   - Sizes (Tizen): main.js 488.5 of 500 KB, settings.js 185.5 of 200 KB.
2. **96r3**: mutants (96r0's and 96r1's are listed under them in `RELAY.md`), `verify:engines --self-test`, the PR (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p) `git -C <wt> show a4b57a11:HANDOVER.md`, the same section.
- (96q1, 96q2) `git -C <wt> show 3bb0b517:HANDOVER.md`, the same section.
- (96r0) `pnpm dev`: the blue key on the channel list opens Search on its field, as before; Back returns to the list.
- (96r1) `pnpm dev`: Settings › Help. DOWN past the seventh row scrolls the list to "Error codes". OK on "What Lablo can do": one page, OK closes it. Then Settings › Appearance › Larger text on, and Help › "The remote's keys": "Press Down for more" beside Close; DOWN shows the rest, UP goes back.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: leg 607's list, `search.recent`, `search.recentClear`, `home.more`, `home.moreFollow`, `home.morePrayer`, `home.morePhone`, `home.moreViewers`, `home.moreHide`, `home.comingLine`, `details.follow`, `details.following`, French `details.watch` ("Voir la chaîne"), and now `settings.helpHint`, `help.down`, `help.up` and five new Help topics (`features`, `phone`, `family`, `prayer`, `licence` in `i18n/help-{ar,fr,es}.ts`), with the last line of `play` and the title and line of `codes`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Done this leg
- PR #51 merged and checked live: 96q is done.
- 96r0 committed. 96r1 done: Help is ten "how do I…" topics in four languages with the error codes on one page at the end, "Your licence" only where Settings has the row, the list scrolls, and a page too long turns in parts. With Larger text the keys' page was cut off at the bottom before this.
- Green: typecheck, lint, unit tests (the last full run failed only on two pins of the old Help hint; fixed, and `settings` and `i18n` re-run green), `build:tv`, and e2e help, telemetry, tv-bundle, settings-loading, about, text-fit. Not run yet: engines, mutants (96r3).
