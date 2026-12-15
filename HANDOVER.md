# Lablo IPTV: relay leg 630 opening prompt (written 2026-12-15 by leg 629)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project` (public while PR #56's CI runs; the watcher makes it private again).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #56 is open and armed at `0138ba10`** (96v: a kids profile in one go, "+ Add" on Who's watching). When this was written, CI had 2 checks passed, 15 running, 2 skipped. State: `RELAY pr --run iptv-20261101-214120`.
- The branch is ahead of `origin` by docs commits only (`806b5217` and this handover). Don't push them until the PR is merged.
- The worktree is clean. Nothing of 96w is built.

## When PR #56's notice comes
- **Merged:**
  1. `git -C <wt> fetch`, then merge `origin/main` into the branch.
  2. 96v's live check: `https://lablo.net/v1/health`, and Vercel's status on the merge commit. 96v changes no web code and has no migration.
  3. Tick 96v in `RELAY.md` (line 1283), and replace its "Left" line.
- **Failed:** read the failed job's log and fix it before anything else. Then scan, flip public, push, and arm again with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.

## Next: 96w, avatars and the one-time intro (`RELAY.md` lines 1296-1301: leg 629's design)
Spec: `docs/design/ux-pass.md`, "### F5" and "### F6" (lines 913-935). Build F6 first, uncommitted until #56 is merged.
1. **Data:** `packages/data/src/viewers.ts`: lines 96-108 (`Viewer`), 148-155 (`colourOf`), 250-282 (the reader), 342-412 (`ViewerChange`, `applyViewerChange`). Tests in `viewers.test.ts`.
2. **Sync:** `packages/data/src/sync-viewers.ts`: lines 60-74 (values) and 113-141 (apply).
3. **Art:** a new `apps/tv/src/startup/avatars.tsx`.
4. **Profiles:** `apps/tv/src/startup/viewers-page.ts`: line 73 (`ViewerAction`), lines 366-379 (`openColours`, the pattern to copy), lines 490-503 (the menu). `ViewersPage.tsx`: lines 51-80 (the row), 136-163 (the colours' dialog), 296-316 (`dialogOf`). `who.css`: lines 37-49 and 118-215.
5. **Picker:** `WhoApp.tsx` lines 30-72 (the tiles).
6. **Words:** `i18n/en-viewers.ts`, and `ar.ts`, `fr.ts`, `es.ts` (grep `viewers.colour`).
7. **F5:** `who.ts`, grep `list.length < 2`; `profile.ts` for the `whoIntro` mark; main's start order.

Then 96x, 96y and 96z (`RELAY.md`, just under 96w).

## What leg 629 checked for 96v, and what it didn't
- 122 mutants, all killed (`<rd>/mutants-96v.py`), after six test gaps were filled.
- Green: `verify:engines --self-test` (44 runs), the whole `pnpm test` (622 files), typecheck, lint, `build:tv`, and e2e `who`, `viewers-page` and `parental-settings`. Leg 628 ran the other touched specs.
- Not run here: the rest of `sync-tvs-api` (CI runs it), any TV.

## Decisions made in 96v (not asked; tell Omar when it ships)
- "+ Add" on the picker asks the PIN whenever the home has a PIN and a kids profile, even with "Ask the PIN for adult profiles" off, and right after an adult's own restart. The query worker checks it too.
- Choosing what a new kids profile can watch asks the PIN, unless it was set in the same go.
- With Larger text, Parental control shows five of its six rows and scrolls, with no arrow saying there is more (Player's page does the same).

## Sizes (Tizen; from legs 627 and 628, not read again in leg 629)
- main.js 489.7 of 500 KB; startup.js 31.6 of 200; settings.js 193.1 of 200 (past about 195, plan a split); the query worker 149.1 of 150 (96w's avatar field must fit in the 0.9 left).

## Omar's press-these-keys (still to give him)
- **(96v, once #56 is merged)** `pnpm dev`, a home with one profile and no PIN:
  1. Settings › Parental control › "Kids profile": it opens Profiles on "Add a kids profile". OK, type a name, Save, the source's login, a new PIN twice. "What they can watch" opens: OK on a group, Back. The row says "Kids · 1 group allowed".
  2. Back: the app starts again and the tiles show the kids profile.
  3. On the tiles, the last one is "+ Add": OK asks the PIN, then a name; the new tile has the focus.
- **(96u, 96t, 96s)** `git -C <wt> show 80fa280c:HANDOVER.md`, section "Omar's press-these-keys".

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs). F2's two questions are built as the spec answers them: the switch on Parental control, and Back stays on the tiles.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: the full list is in `git -C <wt> show 80fa280c:HANDOVER.md`, "Open items for Omar" (96v's seven keys are in it).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
- He asked on 2026-12-15 how many legs remain; the answer then was about 15 to 18. Features he isn't needed for: 96w to 96z are left (96u is done, 96v is in PR #56).
