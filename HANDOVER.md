# Lablo IPTV: relay leg 597 opening prompt (written 2026-12-14 by leg 596)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `407d214b` (96m2) → `13fc0938` (leg 595's handover) → `bfbe0f4b` (96m1) → `ff28fc8b` (96m's split) → … → `0369a975` (PR #46's merge, `origin/main`). All local, not pushed. Tree clean.
- No PR is open: 96m's parts are committed on the branch as each goes green; the PR opens after 96m4 (one PR for all of 96m).

## Next
1. **96m3, T7 (what a One covers):** `grep -n "96m3\." <wt>/RELAY.md` (about line 1333; the full list of files and tests is there). Spec: `<wt>/docs/design/ux-pass.md` T7 :334-346.
   - Files: `LicencePage.tsx` (~80 the elsewhere line, ~188 the Buy label), `LockCard.tsx` ~162, `AddTvScreen.tsx` ~111, `add-tv.ts`, `seats.ts` ~362 `added()`; catalogs `en-licence.ts`, `ar.ts`, `fr.ts`, `es.ts`.
   - "TV added" picks its line from the new seat's `covered` once Your TVs' reload answers (96m1's field, 96m2 draws it on Your TVs).
   - e2e: `licence-two-tvs-api.spec.ts` 90b3 (:330) now opens Your TVs between the Licence page step and the Buy step (BACK returns the focus to `licence/actions/2`); its Buy label expectation changes with 96m3's `upgradeOffered`. Also `licence-two-tvs.spec.ts` and `licence-add-tv.spec.ts` ~206.
2. Then **96m4** (the checks and the PR: touched e2e TV + `-api`, text-fit licence shots ar/fr large, `build:tv`, `verify:web`, `verify:admin`, then `relay.py pr` per CLAUDE.md), then 96n, 96o … in order. 96o is `[waits for Omar: question 4]`: build the recommended option.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query shows `DailyStat` rows and a `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.

## Gotchas from leg 596
- The two `-api` specs ran in 35 s against the existing `apps/web/.next` (`pnpm --dir <wt> exec playwright test -c playwright.web.config.ts licence-seats-api licence-two-tvs-api`): fine while 96m3 changes no server code. `verify:web` in 96m4 rebuilds.
- text-fit gives its Your TVs a Home from before the list opens until after the sync looks, then takes it away (`config.licence.licensed(made.householdId, null)`): the "TV added" looks after it run as a trial. Larger text with the "failed" sync state in French is the tightest Your TVs layout now (the sync row ends about 25 px above the buttons): 96m3 adds nothing there, but keep it in mind.

## Omar's press-these-keys
- 96m2 has none in `pnpm dev` (the dev app has no licence API). Screenshots: `<wt>/artifacts/screenshots/licence-covered-en-tvs.png` (real server: the One's TV "Covered", this TV not), `licence-seats-en-covered.png`, `text-fit/{ar,fr,es,en}-large-licence-tvs*.png`.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list, the 96c-96l words, and 96m2's `licence.tvCovered`, `licence.tvsHint`, `licence.syncWhat`, `licence.syncOff` (96m3's once built).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
