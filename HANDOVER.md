# Lablo IPTV: relay leg 524 opening prompt (written 2026-12-13 by leg 523)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `676a6ec0` (94e2 b-e), pushed; main is `3556beba`. `git status` clean apart from gitignored `artifacts/`.
- No open PR. 94e ships as ONE PR at 94e4 (the production migration before its merge).
- Leg 523's commit: `676a6ec0`, 94e2 ticked. The panel's prices page and writes: `apps/web/admin/prices.ts`, five desk writes in `apps/admin/src/server/desk-writes.ts` (`priceChange`, `priceEnd`, `priceCountry`, `priceFloor`, `priceCopy`), `apps/admin/src/app/prices/page.tsx`, `apps/admin/src/ui/PriceForms.tsx`, `apps/admin/test/prices.admin.test.ts` (15), and the walk's "the prices page…" test. `test:admin` 157, `e2e:admin` 8/8, mutation 33/33.

## Next, in order
1. **94e3. The store channels and the portal checklist** (RELAY.md line 4352; the review lines at 4320-4344; the leg-523 "Done" line under 94e2 at about 4351 maps what exists). An `lg`/`samsung` row made by `priceChangeIn` (and the copy? no: the copy writes only `web` rows) makes a `PortalTask` (grants exist: INSERT all columns, UPDATE `doneAt`; FK `priceId`); a page lists the open tasks, each ticked done by an audited desk write (the model is `PRICE_COUNTRY` in desk-writes.ts plus `guarded-exports.test.ts` and `actions.admin.test.ts`'s count, now 56). The Samsung warning (a preview note, never a refusal): a new Samsung price whose last Samsung task for that country and product was ticked under 3 months ago shows the first allowed day; a US change says it needs Samsung's OK. Runbooks: `docs/runbooks/admin.md` "Prices" (write it: the page, the writes, the floor rule from both sides, the copy form) and `licence.md`'s `LABLO_WEB_PRICES` lines (the fallback for one release). The walk adds a ticked task (`recovery[7]`).
2. Then 94e4 (line 4353) as written: purchase columns, privacy text, `verify:web` + `verify:admin`, the production migration pre-flight (check Neon allows `CREATE EXTENSION btree_gist` for `neondb_owner`; fallback: the write-time overlap check alone), the PR.

## Open items for Omar (carry forward, unchanged)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project** (admin.md "The seal key" step 3). Counsel reviews "Every code we make is also kept encrypted".
- Once 94e merges, prices go in the panel instead of `LABLO_WEB_PRICES`; optional Paymentwall custom pingback parameter for the paid currency (else LG purchases keep only USD).
- Earlier, unchanged: admin work 94f (3-4 legs), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 524 is next.

## Choices to tell Omar (none needs his word)
- 523: a new website or LG price is refused while its floor is above two-thirds of its US dollars (the floor's own rule seen from the price's side: with today's built-in floors a One needs at least US$4.50, a Home US$7.50, an Upgrade US$3.00); Samsung prices have no floor. A price for a period inside a longer one (a price test) adds the longer price's copy from the period's end, so it returns by itself. A scheduled price inside a new price's period is refused until it is cancelled. The copy from `LABLO_WEB_PRICES` takes one typed rate per non-USD currency (`SAR=0.2667`) and runs only while the book has no website price. The panel's times are Cairo time.
- 522: a Paymentwall payment under its floor, or with no plain amount, is answered 400 as before and kept as an `under_floor` payment issue (once per ref; not for test pingbacks); a website order's issue has no household (94f's issues list).
- 521: in book mode a country's QR-only or lock rule applies even without prices of its own (it sells at the `*` price under that rule). `/buy` may show a price up to 60 s old; the order and the TV's QR charge the book's current row.
- 520: the Samsung warning only warns; a floor may not exceed two-thirds of its product's lowest price; the purchase country is the geo country of the request that set the price.
- 519: the first production code made after 94d's deploy should carry key id `MqIhVhVW33M` (`node <wt>/artifacts/519/prod-94d.cjs "D:/My Secrets/Lablo/production.env" <wt> after`).

## Gotchas still to keep in mind
- `licence.ts` → `price-book.ts` → `sale.ts` → `licence.ts` is a cycle, harmless while `sale.ts` and `price-book.ts` use no `licence.ts` export at load time.
- Web tests that set `PriceFloor` or book rows must `resetPriceBook()` before and after.
- `prices.admin.test.ts` wipes every price table before each test (only that file writes them); a new admin test file writing them must not run beside it.
