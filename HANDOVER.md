# Lablo IPTV: relay leg 613 opening prompt (written 2026-12-15 by leg 612)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`: private now.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Clean tree, **no open PR**. PR #50 (96p) merged as `f02afebf` and checked live; `origin/main` is merged into the branch (`553d2fe2`).
- Local commits not pushed (they go out with 96q's PR): leg 611's handover, `586fb9df` (96q1), the merge, `0a46d42d` (plan), this handover's.

## Next
1. **96q2, "Follow" on a programme's details** (`<wt>/RELAY.md`: grep `96q2`; its line holds the design, the files and every pin to move). Read: `apps/tv/src/guide/programme-details.ts` 44-211, `apps/tv/src/guide/ProgrammeDialog.tsx` 10-22 and 60-80 and 140-155, `apps/tv/src/home/home-state.ts` (grep `createDetails`, `HomeComing`), `apps/tv/src/main.tsx` (grep `createGuide(`, `coming: { list`). Already built in 96q1: `settings.follows.openAdd(title)` and `titleFollow(title)`. So main only needs the label's state and the callback.
2. **96q3, the checks and the PR** (grep `96q3`). 96q1's text-fit, themes, kids, the prayer tile's walk, the Arabic and light-theme screenshots, engines and mutants are **not done yet**; only `home.spec.ts` ran in e2e. PR flags: `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
3. **Budgets:** main.js (Tizen) 494.8 of 500 KB, the query worker 272 bytes left. Before 96r, move something out of main.js (a lazy file), or the next parts won't fit.

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p) `git -C <wt> show a4b57a11:HANDOVER.md`, the same section.
- (96q1) `pnpm mock` + `pnpm dev`: header › Home, DOWN to the last row, "Get more from Lablo". OK on "Follow a team or a show": My teams' add form; Back twice: Home, on the same tile. On the last tile, "Hide this row": the row goes, the focus on the row above, and it stays gone after Ctrl+R. With `?locale=ar-SA` the second tile is prayer times: OK shows the offer's card.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: leg 607's list, `search.recent`, `search.recentClear`, and now `home.more`, `home.moreFollow`, `home.morePrayer`, `home.morePhone`, `home.moreViewers`, `home.moreHide`, `home.comingLine`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Done this leg
- 96p merged, checked live and ticked. 96q split into three; 96q1 (Home's last shelf) built: lint, typecheck, whole `pnpm test`, `build:tv` and `home.spec.ts` green.
- This leg's gotchas are in memory ("Leg 612" in the UI-test note and the git-mv note).
