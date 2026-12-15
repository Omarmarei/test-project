# Lablo IPTV: relay leg 614 opening prompt (written 2026-12-15 by leg 613)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`: private now.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Clean tree, **no open PR**. `origin/main` (PR #50) is merged into the branch.
- Local commits not pushed (they all go out with 96q's PR): `586fb9df` (96q1), the merge, two docs commits, `5a8468e2` (96q2 and most of 96q3's checks), this handover's.

## Next
1. **Finish 96q3** (`<wt>/RELAY.md`: grep `96q3`; its "Left, in order" line):
   1. Mutants: `python -X utf8 -I "<rd>/mutants-96q.py" "<wt>" "<log dir>"` (34, dry-checked, **not run**). Nothing else may run in the worktree meanwhile: the e2e mutants use the dev server, and they edit source files. M1-M28 are unit tests (fast); M29-M34 are e2e. Read which test failed before counting a kill.
   2. `pnpm verify:engines --self-test` (Tile and Dialog CSS changed). Needs `pnpm build:tv` after the mutants, and Docker running.
   3. The PR for 96q: secrets scan, public, `gh pr create`, then `relay.py pr` with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`. Whole unit suite, lint and typecheck were green at `5a8468e2`, and so was `build:tv`.
2. **Then 96r** (grep `96r`; spec `docs/design/ux-pass.md`, `### L3` and `### L4`). **Budget first:** main.js (Tizen) is 495.4 of 500 KB, the query worker about 270 bytes from its limit. Move something out of main.js (a lazy file) before adding to it.

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p) `git -C <wt> show a4b57a11:HANDOVER.md`, the same section.
- (96q1) `pnpm mock` + `pnpm dev`: header › Home, DOWN to the last row, "Get more from Lablo". OK on "Follow a team or a show": My teams' add form; Back twice: Home, on the same tile. On the last tile, "Hide this row": the row goes, the focus on the row above, and it stays gone after Ctrl+R. With a first start in `?locale=ar-SA` the second tile is prayer times: OK shows the offer's card.
- (96q2) Header › Guide, RIGHT to the next programme, OK, RIGHT to "Follow", OK: My teams' form with the title filled in. OK: it is followed. Back: the guide on the same cell. OK again: the button reads "Following".

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: leg 607's list, `search.recent`, `search.recentClear`, `home.more`, `home.moreFollow`, `home.morePrayer`, `home.morePhone`, `home.moreViewers`, `home.moreHide`, `home.comingLine`, and now `details.follow`, `details.following`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Done this leg
- 96q2: "Follow" second on a programme's details, in the guide and over Home (none for kids). The details dialog is now 1,500 px wide (1,700 with Larger text), so five buttons stay on one line in French.
- 96q3 in part: text-fit in four languages and both sizes, themes, kids, the prayer tile's walk. It found two labels cut with Larger text; both shortened.
- This leg's gotcha (measuring a button row) is in memory (the text-fit note).
