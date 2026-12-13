# Lablo IPTV: relay leg 523 opening prompt (written 2026-12-13 by leg 522)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `fdd8471f` (94e2a), pushed; main is `3556beba`. `git status` clean apart from gitignored `artifacts/`.
- No open PR. 94e ships as ONE PR at 94e4 (production migration before its merge).
- Leg 522's commits: `f2819230` (94e1 finished and ticked: the third e2e server on port 3103 with `lablo_e2e_book`, `apps/web/e2e/price-book.spec.ts`, mutation 17/17, dev `lablo` migrated), `fdd8471f` (94e2a: the pingbacks' floor from `PriceFloor`, `under_floor` payment issues, 503 on a failed read, mutation 10/10).

## Next, in order
1. **94e2 parts (b)-(e)** (unticked). Read in RELAY.md: grep `94e2. The prices page` (about line 4348), then the two lines under it, `Partial (leg 522), part (a)` and `Left, in order (94e2)`. The "Left" line holds the code map with exact files and line ranges (the 94d model: `apps/web/admin/batches.ts:197-223`, `apps/admin/src/server/desk-writes.ts` 307-319 / 545-634, `apps/admin/src/app/actions.ts:111-113`, `apps/admin/src/ui/DeskWrite.tsx:56-73`, `apps/admin/test/batches.admin.test.ts` 169/190/225, `apps/admin/e2e/walk.spec.ts` 730-814). Also review lines 2, 3, 6, 7, 11 (grep `Review (leg 520`). Don't re-explore what that line maps.
2. Then 94e3 and 94e4 as written in RELAY.md.

## Open items for Omar (carry forward, unchanged)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project** (admin.md "The seal key" step 3). Counsel reviews "Every code we make is also kept encrypted".
- Once 94e merges, prices go in the panel instead of `LABLO_WEB_PRICES`; optional Paymentwall custom pingback parameter for the paid currency (else LG purchases keep only USD).
- Earlier, unchanged: admin work 94f (3-4 legs), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 523 is next.

## Choices to tell Omar (none needs his word)
- 522: a Paymentwall payment under its floor, or with no plain amount, is answered 400 as before and now also kept as an `under_floor` payment issue (once per ref; not for Paymentwall's test pingbacks). The issue row stays after a later resend succeeds (a history entry). A website order's issue has no household, so it shows only on a future issues list (94f), not on a household page.
- 521: in book mode a country's QR-only or lock rule applies even without prices of its own (it then sells at the `*` price under that rule). The `/buy` page may show a price up to 60 s old; the order and the TV's QR always charge the book's current row.
- 520: the Samsung warning only warns; a Paymentwall floor may not exceed two-thirds of the lowest price of its product; the purchase country is the geo country of the request that set the price.
- 519: the first production code made after 94d's deploy should carry key id `MqIhVhVW33M` (`node <wt>/artifacts/519/prod-94d.cjs "D:/My Secrets/Lablo/production.env" <wt> after`).

## Gotchas found this leg (not yet in memory elsewhere)
- `licence.ts` now imports `price-book.ts`, which imports `sale.ts`, which imports `licence.ts`: a cycle, harmless because `sale.ts` calls nothing from `licence.ts` at load time. Keep it that way (no top-level use of `licence.ts` exports in `sale.ts` or `price-book.ts`).
- Web tests that set `PriceFloor` or book rows must `resetPriceBook()` before and after: the read is kept on `globalThis` per test file, keyed by nothing but time.
- Still unchecked: whether Neon lets `neondb_owner` run `CREATE EXTENSION btree_gist` (94e4's pre-flight dry run; fallback: the write-time overlap check alone).
