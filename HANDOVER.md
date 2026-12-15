# Lablo IPTV: relay leg 611 opening prompt (written 2026-12-15 by leg 610)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`). `<rd>` = `C:/Users/Omarm/.claude/relay/iptv-20261101-214120`.
- Branch: `relay/iptv-20261101-214120`. Repo `Omarmarei/test-project`: **private**, no PR open.
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Local commits, **not pushed** (they go out with 96p's PR at 96p4): `3a197d11`, `4076a237` (merge of origin/main), `5785cd3d` 96p1, `ff615819` 96p2, `bd40ea88` (leg 609 handover), `35c29227` (leg 610's 96p3 note), then this handover's commit.
- **Uncommitted on purpose: 96p3's code, 24 files** (22 modified + new `packages/data/src/searches.ts` and `searches.test.ts`). Not green: the query worker is **61 bytes over** its budget (153,661 of 153,600 bytes). A copy is in `<rd>/96p3.patch`. `tools/build/src/budgets.ts` is back as it was (not in the diff).

## Next
1. **94f6's live check, after 2026-12-15 06:00 UTC (08:00 Cairo):** a read-only query should show `DailyStat` rows and a `JobRun` `daily` (copy `artifacts/537-tools/prod-94f.cjs check`). Then tick 94f6 and 94f.
2. **Finish 96p3:** read its note in `<wt>/RELAY.md` (`grep -n "Leg 610 (2026-12-15), partial" <wt>/RELAY.md`): what is done, file by file, and what is left, in order. First, take at least 61 bytes (aim ~300) out of the query worker. The code that lands there: `withSearch` (`packages/data/src/searches.ts`), the one `search`/`searchesClear` branch in `profile.ts` `applyProfileEdit`, and the `searches` lines in `viewers.ts` `dataOf`/`topData`/`withTop`. Ideas: dedupe by exact match (drop `toLowerCase`, and update searches.test's case test), or anything else in those lines. To read exact bytes, add ` [${bytes}]` to `kb()` in `tools/build/src/budgets.ts` for one build, then revert it. Then do the rest of the list: `build:tv` (main.js was 489.8 of 500), lint, `pnpm typecheck`, `pnpm test`, e2e `search.spec.ts` recent walk, text-fit ar/fr Larger text, mutants, commit.
3. **96p4:** lint, typecheck, `pnpm test`, `build:tv`, then the touched e2e one spec at a time (home, search, channel-edits, text-fit, hero shots, backup-api), then the mutants: `python -X utf8 -I <rd>/mutants-96p.py "<wt>" "<log dir>"` (M1–M36 written; add 96p3's before any run), then the PR (`--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).

## Omar's press-these-keys (still to give him)
- (96o) `git -C <wt> show 99546983:HANDOVER.md`, section "Omar's press-these-keys".
- (96p1) `pnpm mock` + `pnpm dev`: header › Home; UP from the first shelf: the live header's buttons, with "Live TV" where "Home" was. RIGHT to the gear, OK: Settings; Back: Home, on the gear. DOWN: the first shelf. Green on Home: the guide. In Arabic the buttons run from the right.
- (96p2) header › Search, "All", type `lablo test`: the channel tiles show their numbers in the corner (the two "Lablo Test 1 SMPTE" are 1 and 12) and the programme on now under the name. Settings › Larger text: "Lablo Sports T… HD" keeps its HD.
- (96p3, once done) Search, type `lablo`, open a tile, Back, Back, open Search again: "Recent searches" lists `lablo`; OK on it searches it; the last row clears the list.

## Checks for Omar (TV)
- W1 and W9 on both TVs: a catch-up channel's live timeline (OK/LEFT/RIGHT, the key strip above the bar), and "behind live"/"Go live" at the live end in Arabic.

## Open items for Omar (unchanged)
- UX pass questions 1–9 are open (§2); legs build option (a). W8 follows the spec's default (ux-pass.md:88): searches stay on this TV, per profile, and are never backed up or synced.
- `PaymentStart` rows; counsel lines; Samsung refunds; Paymentwall's `PAID_AMOUNT`; CI's 53 test rows; `ADMIN_SEAL_KEYS`; `LABLO_ALERT_NTFY_URL`; 94a's setup (his first sign-in on joudy.lablo.net).
- Native reviews (step 46) in ar/fr/es: leg 607's list, plus 96p3's `search.recent` and `search.recentClear` (ar: "عمليات البحث الأخيرة", "مسح عمليات البحث الأخيرة").
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. Legs are capped at 700.

## Gotchas found this leg (not yet elsewhere)
- 96p3 refuses a search text over 60 characters instead of cutting it, and keeps `search`/`searchesClear` in one `applyProfileEdit` branch, both for the query worker's budget. The spec's tests still hold.
- check-backup's `bare` is now `backupDoc(loginsProfile())`, not `withoutLogins(...)`: the backup also drops the searches.
