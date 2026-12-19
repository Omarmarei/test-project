# Lablo IPTV: relay leg 708, fix PR #129 (step 103b3), then commit 103c1
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`. All work happens there, never in the main checkout.

## State
- **PR #129 (103b3, tablets' two panes) failed CI** at `43864c5e`: `verify (e2e 2/4)`, `e2e/touch-live.touch.ts:89` "the tab bar and the Live tab fit, fr-CA": the bold tab bar at 360x800 cut "Rechercher" (`search.open`) by 6 px, twice (CI's Linux fonts; it fits on Windows). Everything else green. The repo is private again.
- Local commits not pushed: the handover commits after `43864c5e` (HANDOVER.md only).
- **Uncommitted in the worktree, two pieces of work mixed:**
  1. **The fix for #129 (done, not pushed):** a touch word `touch.search` ("Search"; fr "Chercher", es "Buscar", ar "البحث") in `apps/tv/src/i18n/en-touch.ts`, `fr.ts`, `es.ts`, `ar.ts`; `en-licence.test.ts` (+1 line: touch.search read by touch-live.tsx); `apps/tv/src/touch/touch-live.tsx` uses `t('touch.search')`. The fix-only copy of touch-live.tsx (PR head + that line) is `<rd>/fix129-touch-live.tsx`. i18n/touch/ui-tokens unit tests passed with it (11,443). Still to do in the fix: ADR-011 line 81 (`search.open` → `touch.search` among the tab names), and the plan line under 103b3.
  2. **Step 103c1 (done and green, waits for #129):** `player-state.ts`/`.test.ts` (`frame`), `exo-engine.ts`/`.test.ts` (`shellRect`), new `touch/touch-player.tsx` + `.test.ts`, `touch-icons.tsx` (back), `touch-app.css` (portrait player block at the end), `touch-live.tsx` (TouchPlayer wiring; its 103c1 diff alone is `<rd>/p103c1-touch-live.patch`), `e2e/touch-live.touch.ts` (new test "the player held upright" at the end, plus `near`), RELAY.md (103c split, 103c1 ticked with Done/Checked/Left for later). PR body ready: `<rd>/pr-103c1.md`. Mutation 11/11 (`m103c1.out`).

## Do, in order
1. **Fix #129:** build the fix commit on the PR head with `<rd>/fix-on-head.sh` (it hashes worktree files): first copy `<rd>/fix129-touch-live.tsx` over `apps/tv/src/touch/touch-live.tsx`, edit ADR-011 line 81, pass the fix's files (the five i18n files, en-licence.test.ts, touch-live.tsx, the ADR); then `git -C <wt> read-tree HEAD` (index to the new head) and `git apply <rd>/p103c1-touch-live.patch` to put 103c1 back. Run `pnpm exec playwright test --project=touch e2e/touch-live.touch.ts e2e/touch-tabs.touch.ts` and unit. Scan, flip public, push, arm with the same command (`--min-checks 24`).
2. When #129 merges: the usual merge check (fetch, merge origin/main, health, Vercel, repo_watch), tick `103b`, then commit 103c1 (the whole unit run, typecheck, lint, `build:tv` again: Samsung main.js was 499.9 KB of 500), PR from `<rd>/pr-103c1.md`, arm.
3. Then 103c2 (RELAY.md: grep `103c2.`).

## For Omar (nothing blocks)
- Unchanged: `next-670.md` and `Lablo-docs/omar-checklist.md` §2 (the look question, §2 Android 3).
