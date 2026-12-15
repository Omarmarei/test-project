# Lablo IPTV: relay leg 622 opening prompt (written 2026-12-15 by leg 621)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #53 (96s) is open and armed** at `49b8f6d2`; the repo is public until the watcher merges it. `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120` shows its state (still in CI when this was written).
- Three local commits are not pushed, all docs: leg 620's handover, `6a8b2d33` (96t's notes), leg 621's handover.
- **96t is in the tree, uncommitted on purpose** (23 or so files under `apps/tv/src`, `tools/engines/src` and `e2e/`); `<rd>/96t.patch` is the same work. If PR #53 needs a fix first, `git diff --binary > <rd>/96t.patch` again, revert those files, fix, then apply it back.

## Next
1. **When the notice for PR #53 comes:**
   - Merged: `git -C <wt> fetch`, merge `origin/main` into the branch, check that the repo is private, Vercel's status on the merge commit is green and https://lablo.net/v1/health answers 200. **It changes the phone's pages**, so also check that production serves the new words: `remote.helperFull` and `helper.tvs.forgetBody` say "Settings › Family helpers" (find "Family helpers" in the scripts `https://lablo.net/h` loads). Then tick 96s in `RELAY.md` (grep `96s`), with a progress row.
   - Failed: read the failed job's log, fix it alone, scan, flip public, push, arm again with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
2. **Finish 96t.** `RELAY.md`, grep `96t`: what is built, what was decided, what is left in order. The rows with a city are now 0 enabled, 1 city, 2 alertAll, 3 fajr, 4 sunrise, 5 dhuhr, 6 asr, 7 maghrib, 8 isha, 9 calc, 10 hijri, 11 hijriAdjust, 12 countdown, 13 remove (14 in all). The calculation page is the screen `prayer-calc`, zone `rows`: method, school, then far where it shows. Test ids: `prayer-calc` is the row, `prayer-calc-page` the page, `prayer-calc-times` its line of times.
   - `e2e/prayer-settings.spec.ts` lines 120-193: '15' is '14'; the method, school and far checks move to the calculation page (OK on row 9; Makkah has no far row); Isha is row 8; the times' walk is rows 2 to 8. Add: "Alert for all prayers" on Notice, each of the five rows' lines ends with it; and a suggested city picked with nothing typed (`?country=SA`).
   - `e2e/city-picker.spec.ts` lines 150-160 and 205-220: rows `[]` and count '0' hold only if the page has no `country` in its address (the browser adapter takes it from `?country=`, null without it). Check that, and add a look with `&country=SA`.
   - `e2e/text-fit.spec.ts` lines 118-124 (`ALERTED_ROWS`: isha 8, maghrib 7, asr 6, dhuhr 5, fajr 3) and 942-1013 (the walk: counts '14', bottom at 8, hijri 10, adjust 11, countdown 12, remove 13, `upToPrayerClearOfNow(page, remote, 10)`); add looks at the calculation page and at "Mixed". Its city (a Montreal borough, 45.6 N) has no far row: the far row's look needs a city above 48 N.
   - New one-line texts under 1,700 px at 35 px in French and Spanish: `node <wt>/artifacts/84f-tools/measure.mjs <wt> <input.json>` (`prayer.alertAllHint`, `prayer.calcHint` with the longest method, a moved prayer's line with ` · ` and `prayer.alertOff`, and the five times in one line).
   - Then mutants (list first), the whole `pnpm test`, `pnpm build:tv`, `pnpm verify:engines --self-test`, the architecture note, the PR once #53 is merged.
3. Then 96u: a PIN for adult profiles (F2), `docs/design/ux-pass.md`, grep `### F2`.

## Sizes (Tizen, at 96s; 96t not built yet)
- main.js 489.2 of 500 KB. **settings.js 190.2 of 200 KB**; 96t was estimated at 2 KB. If it passes about 195 KB, plan a split (a lazy file for one page, as search.js in 96r0) before 96u.
- The query worker 149.7 of 150 KB.

## Omar's press-these-keys (still to give him)
- **(96t, once built)** `pnpm dev`, Settings › "Prayer times":
  1. With no city: OK on the city's row with `?country=SA` lists Saudi cities before anything is typed; DOWN and OK pick one.
  2. "Alert for all prayers": RIGHT to Notice, and each prayer's line ends with "Notice". Change one prayer alone: the row says "Mixed".
  3. "Calculation": RIGHT on the method moves the times in the line above.
- **(96s)** `git -C <wt> show d3ce0fdd:HANDOVER.md`, section "Omar's press-these-keys"; it also lists where 96o to 96r2's are.

## The 3 riskiest changes in PR #53
- LEFT and RIGHT on Parental's and Backup's switches now change them (before, only OK did). The PIN and the "Off" question still come first.
- "Open the guide" closes Settings (and Home) by the Guide key's own way.
- The phone pages' two strings change on lablo.net at the merge. A TV on an older build still says "Trusted phones" until it updates.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar
- UX pass questions 1-9 are open (§2); legs build option (a), and L6 follows its default (the prayer tile only on Arabic or Gulf TVs).
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; 94a's setup (his first sign-in on joudy.lablo.net).
- `LABLO_ALERT_NTFY_URL`: whether the admin Vercel project has it was not checked.
- Native reviews (step 46) in ar/fr/es: the list in `git -C <wt> show 10a1c3b7:HANDOVER.md` ("Native reviews"), leg 620's rewordings (French `helpers.openRemote` and `groups.intro`, Spanish `groups.intro` and `viewers.intro`), and 96t's eight new keys (`prayer.calc`, `calcHint`, `alert.mixed`, `alertOff`, `alertAll`, `alertAllHint`, `hijriAdjust.none`, `enabledHint.noCity`).
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.
