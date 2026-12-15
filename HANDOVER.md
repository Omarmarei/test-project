# Lablo IPTV: relay leg 619 opening prompt (written 2026-12-15 by leg 618)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #52 (96r) is open and armed** at `03e93c7a`; the repo is public until the watcher merges it. `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120` shows its state (still pending when this was written).
- Two local commits are not pushed: leg 617's and leg 618's handovers.
- **The tree is dirty on purpose: all of 96s is uncommitted**, because PR #52 was still open. About 37 files under `apps/tv/src` and `apps/web/src/phone`, two of them new: `apps/tv/src/settings/stepped-value.tsx` and `empty-page.tsx`. The same work is in `<rd>/96s.patch`.
- Checked on it: `pnpm typecheck`, `pnpm lint:cached`, and the unit tests under `apps/tv/src/settings` and `apps/tv/src/lazy` (54 files). **Not run:** the whole `pnpm test`, any e2e, `build:tv`, the web tests. Nobody has looked at it in a browser yet, and the new behaviour has no tests of its own.

## Next
1. **When the notice for PR #52 comes:**
   - Merged: `git -C <wt> fetch`, merge `origin/main` into the branch, check that the repo is private, Vercel's status on the merge commit is green and https://lablo.net/v1/health answers 200. Then tick 96r3 and 96r in `RELAY.md` (grep `96r3`), with a progress row. It has no server change, so that is the whole live check. After that 96s can be committed as its parts pass.
   - Failed: read the failed job's log, fix it alone (96s is not in that PR: set it aside with the patch if the fix needs a clean tree), scan, flip public, push, arm again with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **Finish 96s.** `RELAY.md` under `- [ ] 96s.` (line 1398 on) says what is built and lists what is left in order: unit tests, e2e, the remaining "Trusted phones" in docs and test comments, then the whole suite, mutants, `build:tv`, `verify:web`, engines and the PR. Spec: `docs/design/ux-pass.md` lines 792-832.
   - Start by reading the diff (`git -C <wt> diff -- apps/tv/src/settings apps/tv/src/lazy apps/tv/src/main.tsx ':!*.test.ts'`).
   - **Look first at these, they are unproven:**
     - The lines under the header are one line, so `groups.intro` and `viewers.intro` may be cut in French or Spanish at Larger text. `e2e/text-fit.spec.ts` reports that as `cut`.
     - Every value on the Player, Appearance, Accessibility, Prayer, Parental and Backup pages now keeps 64 px for its chevrons, so a long name beside it may wrap or spill.
     - `nav.handle('GUIDE')` runs inside the page's own `onSelect` (`settings-state.ts`, the reminders page's `guide.open`). Only reading the code says this works, from the live list and from Home.
     - `helpers-page.ts` reads the phones again each time another screen over it closes; a lazy file's loading screen may cause one extra read.
3. Then 96t: a simpler Prayer times page (G5), `docs/design/ux-pass.md` from line 834.

## Choices made in 96s that the spec left open
- Backup's main switch steps with LEFT/RIGHT as its spec recommends, and "Off" still asks its question. "Usage reports", "Remind me", "Clean channel names" and the locked groups stay OK-only, with no chevrons.
- With the pointer in use the back chevron is hidden, because a click is OK and OK only goes forward.
- The tip "Let your phone help" is marked as known, not shown, when the remote closes back onto "Family helpers".

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p) `git -C <wt> show a4b57a11:HANDOVER.md`, the same section.
- (96q1, 96q2) `git -C <wt> show 3bb0b517:HANDOVER.md`, the same section.
- (96r0, 96r1) `git -C <wt> show f13003bb:HANDOVER.md`, the same section.
- (96r2) `git -C <wt> show 11f2dd24:HANDOVER.md`, the same section.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: leg 607's list, `search.recent`, `search.recentClear`, `home.more`, `home.moreFollow`, `home.morePrayer`, `home.morePhone`, `home.moreViewers`, `home.moreHide`, `home.comingLine`, `details.follow`, `details.following`, French `details.watch` ("Voir la chaîne"), `settings.helpHint`, `help.down`, `help.up`, five Help topics (`features`, `phone`, `family`, `prayer`, `licence` in `i18n/help-{ar,fr,es}.ts`) with the last line of `play` and the title and line of `codes`, `help.openSources`, `help.sendReport`, `player.help`, the third line of Help's `support`, and `connection.verdict.app`, `.test`, `.ok`. **96s adds:** `settings.helpers` and its hint (French "Aide des proches", Arabic «مساعدو العائلة»), the hints of follows, remote, connection, prayer, licence, viewerList and groups, `helpers.none`, `helpers.failedRead`, `helpers.openRemote`, `reminders.openGuide`, `groups.intro`, `viewers.intro`, `remote.what`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Sizes
- At 96r: main.js 489.1 of 500 KB and settings.js 187.2 of 200 KB (Tizen); the query worker 149.7 of 150 KB. 96s was not built, so its sizes are unknown.
