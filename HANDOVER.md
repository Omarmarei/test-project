# Lablo IPTV: relay leg 618 opening prompt (written 2026-12-15 by leg 617)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Clean tree. **PR #52 (96r: Help as "how do I…", Search in its own file) is open and armed** at `03e93c7a`; the repo is public until the watcher merges it. Only leg 617's handover commit is local and not pushed.
- `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120` shows its state.

## Next
1. **When the notice for PR #52 comes:**
   - Merged: `git -C <wt> fetch`, merge `origin/main` into the branch, check that the repo is private, Vercel's status on the merge commit is green and https://lablo.net/v1/health answers 200. Then tick 96r3 and 96r in `RELAY.md` (grep `96r3`), with a progress row. There is no server change in it, so that is the whole live check.
   - Failed: read the failed job's log, fix it, scan, flip public, push, arm again with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
   - Until it is merged, 96s stays uncommitted and nothing is pushed.
2. **96s: settings hints, value cues, empty pages (G2, G3, G4).** Spec: `docs/design/ux-pass.md` lines 792-832 (read only those). Nothing is built yet. lablo.net deploys on its merge (the phone's catalogs change). Suggested split: G2 (words only), then G3, then G4, then checks and the PR.
   - **The spec's line numbers drifted.** Where the words are now:
     - `i18n/en-settings.ts`: `reminders.intro`/`.none` 23-24, `connectionHint` 197, `licenceHint` 218, `remoteHint` 221, `helpers`/`helpersHint` 223-224, `viewerListHint` 226, `helpers.none` 228, `groupsHint` 285, `followsHint` 293, `prayerHint` 295, `groups.intro` 407. `en-viewers.ts:22` `viewers.intro`.
     - ar.ts 70-71, 554, 572-585, 816-824, 983, 1246. fr.ts 546-547, 715, 733-743, 800-810, 918, 1278. es.ts 584-585, 753, 771-781, 839-849, 956, 1317.
   - **"viewer" is "profile" since G6/V5:** today's `viewerListHint` and `viewers.intro` say "profile", so write G2's two lines with "profile", not the spec's "viewer".
   - **Other places that say "Trusted phones"** (it becomes "Family helpers"): the phone's `remote.helperFull` and `helper.tvs.forgetBody` (`apps/web/src/phone/catalog.ts:255,306` English, `:808,858` Arabic; `catalog-fr.ts` and `catalog-es.ts` `:247,298`); `i18n/en-tips.ts:26` names it in a comment (check the tip's own words); Help quotes the row by `HELP_NAMES.phones`, so it follows by itself.
   - **Tests that pin the old words:** `helpers-view.test.ts:49,83`, `parental-view.test.ts:106` (and the other rows near 77-106), `help-page.test.ts:352`, `unmatched-screen.test.ts`.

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
- Native reviews (step 46) in ar/fr/es: leg 607's list, `search.recent`, `search.recentClear`, `home.more`, `home.moreFollow`, `home.morePrayer`, `home.morePhone`, `home.moreViewers`, `home.moreHide`, `home.comingLine`, `details.follow`, `details.following`, French `details.watch` ("Voir la chaîne"), `settings.helpHint`, `help.down`, `help.up`, five Help topics (`features`, `phone`, `family`, `prayer`, `licence` in `i18n/help-{ar,fr,es}.ts`) with the last line of `play` and the title and line of `codes`, `help.openSources`, `help.sendReport`, `player.help`, the third line of Help's `support`, and `connection.verdict.app`, `.test`, `.ok`. 96s adds its own.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Done this leg
- 96r3's checks. New e2e: the network coming back closes Help over the offline card and the channel plays; "Send a report" on the connection page, refused then sent, in en, ar and en-XA; the lock card covers an open Search (no test checked that before). 46 of 46 mutants killed, engines self-test green (44 runs), the whole unit suite, typecheck, lint and `build:tv` green.
- Sizes: main.js 489.1 of 500 KB and settings.js 187.2 of 200 KB (Tizen); the query worker is at 149.7 of 150 KB, so any new field it reads needs room made first.
