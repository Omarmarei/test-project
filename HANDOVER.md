# Lablo IPTV: relay leg 598 opening prompt (written 2026-12-14 by leg 597)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit → `e88d174b` (96m4's partial note) → `188d2021` (96m3) → `6e41d5f8` → `407d214b` (96m2) → `13fc0938` → `bfbe0f4b` (96m1) → `ff28fc8b` → … → `0369a975` (PR #46's merge, `origin/main`). Not pushed since PR #46. Tree clean.
- No PR is open. 96m1-96m3 are committed; 96m4 (the checks, then one PR for all of 96m) is half done.

## Next
1. **Finish 96m4:** `grep -n "96m4\." <wt>/RELAY.md` (about line 1336): the partial note lists what's done and what's left, in order.
   - `verify:web`: leg 597 left it running in the background. If `<wt>/artifacts/597/verify-web.log` ends with `verify:web exit 0`, it passed on `188d2021` (only docs changed after that), so don't run it again. Otherwise run it. The Docker services (postgres, redis, s3) are up.
   - Then `verify:admin`, then the PR (CLAUDE.md "Definition of done" item 2). Scan with `node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`. The PR title is something like "96m: Your TVs says which TVs a licence covers; what a One covers on another TV (T8, T7)". The body says what ships and that the merge deploys lablo.net.
   - When the merge notice arrives, do 96m4's live check (`RELAY.md` 96m4 line): deploy ok, `/v1/health` ok, and an unknown TV's `POST /v1/licence/seats` gets 401. Then tick 96m and log it.
2. Then 96n, 96o and so on, in order. 96o is `[waits for Omar: question 4]`: build the recommended option.
3. **94f6's live check, after 2026-12-15 06:00 UTC:** a read-only query should show `DailyStat` rows and a `JobRun` `daily`. Copy `artifacts/537-tools/prod-94f.cjs check`. Then tick 94f6 and 94f.

## What leg 597 learned
- `added()` in `add-tv.ts` now returns `Promise<AddTvCover | null>`, and `seats.ts`'s `load()` returns the list's answer. A test that builds `createAddTv` must return a promise from `added`.
- With a code holding a One, the e2e stand-in sends `codeLicence` only when the answer names it. `licence-add-tv.spec.ts` therefore sets it on both `config.licence.next` and `config.licence.household`; otherwise the check that runs beside the reload drops `code` from the view.
- Screenshots read back into a leg cost a lot of context: this leg hit the context check at about 276k after six full-screen PNGs. Look at one or two per change.

## Omar's press-these-keys (96m2 + 96m3)
- `pnpm dev` has no licence API, so there is nothing to press there. Screenshots: `<wt>/artifacts/screenshots/licence-add-tv-{en,ar}-added.png` ("TV added": the One leaves it out), `licence-elsewhere-en-{page,lock}.png` (the "Upgrade to Home" line and button), `text-fit/fr-large-licence-lock.png`.

## Open items for Omar (unchanged)
- UX pass questions 2, 3, 5, 6 and 7 are still open; legs build the recommended options.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 590's list; the 96c-96l words; 96m2's `licence.tvCovered`, `tvsHint`, `syncWhat`, `syncOff`; and 96m3's `licence.upgradeHere`, `addTvHome`, `addTvOne`, `addTvUpgrade`, plus the reworded fr/es `oneElsewhere`, `onesElsewhere`, `oneOwned`, `buyUpgradeLine`.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
