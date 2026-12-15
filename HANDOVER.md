# Lablo IPTV: relay leg 615 opening prompt (written 2026-12-15 by leg 614)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`: public while PR #51's CI runs; the watcher makes it private after.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #51 is open and armed** at `524df055` (96q: Home's "Get more from Lablo", "Follow" on a programme). `relay.py pr --run <run>` shows its state.
- One local docs commit after it (the plan and this handover), not pushed.
- **Uncommitted on purpose: step 96r0** (search.js), all green, also saved as `<rd>/96r0.patch`:
  - changed: `apps/tv/src/lazy/remote-file.ts`, `live/LiveApp.tsx`, `main.tsx`, `search/search-state.ts`, `docs/adr/ADR-014-…md`, `e2e/tv-bundle.spec.ts`, `tools/build/src/lazy-files.ts` and its test;
  - new: `apps/tv/src/lazy/search-file.ts` and its test, `apps/tv/src/search/search.ts`, `apps/tv/src/search/search-id.ts`.

## When PR #51's notice arrives
- **Merged:** bring the branch up to date (`git merge origin/main`), do the live check (Vercel's status on the merge commit, `lablo.net/v1/health` 200, repo private; TV-only change), tick 96q3 and 96q in `RELAY.md`. Then commit 96r0 as its own commit and tick it.
- **Failed:** read the failed job's log first. The first run failed on a real defect (French's five buttons wrapped on Linux), fixed in `524df055`. If a fix must be pushed, commit only its files: 96r0 stays out of PR #51. Repo public in its own call, push, then arm again with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`, and check that ARMED names the new commit.

## Next
1. **96r1** (L3, Help as "how do I…"): `RELAY.md`, grep `96r`: the map there has Help's files, the tests that pin Help, and where the spec has drifted. Spec: `docs/design/ux-pass.md` lines 640-656. Costs main.js nothing; settings.js is at 183.5 of 200 KB.
2. **96r2** (L4, the buttons that do the step): spec lines 657-669; the map's `openHelp` lines. main.js (Tizen) is 488.4 of 500 KB with 96r0. The query worker is still about 270 bytes from its limit.
3. **96r3**: mutants (96r0's are named in its "Left" line), engines, the PR.

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p) `git -C <wt> show a4b57a11:HANDOVER.md`, the same section.
- (96q1, 96q2) `git -C <wt> show 3bb0b517:HANDOVER.md`, the same section.
- (96r0) `pnpm dev`: the blue key on the channel list opens Search on its field, as before; Back returns to the list.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: leg 607's list, `search.recent`, `search.recentClear`, `home.more`, `home.moreFollow`, `home.morePrayer`, `home.morePhone`, `home.moreViewers`, `home.moreHide`, `home.comingLine`, `details.follow`, `details.following`, and now French `details.watch` ("Voir la chaîne").
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Done this leg
- 96q3: 34 of 34 mutants killed (one needed a new test: Home's hidden row and a catalog swap), `verify:engines --self-test` green, PR #51 opened. The 3 riskiest changes in it: Home's new last shelf (`home-state.ts`), `follows-page.ts` `openAdd(title)`, the programme details' width (`Dialog.css`).
- 96r mapped and split in four; 96r0 built: Search moved to search.js, main.js (Tizen) 495.4 to 488.4 KB.
