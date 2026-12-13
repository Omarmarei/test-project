# Lablo IPTV: relay leg 525 opening prompt (written 2026-12-13 by leg 524)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `a40cc8cb` (94e3), pushed; main is `3556beba`. `git status` clean apart from gitignored `artifacts/`.
- No open PR. 94e ships as ONE PR at 94e4 (the production migration before its merge).
- Leg 524's commit `a40cc8cb`, 94e3 ticked (RELAY.md "Done (leg 524)" line under 94e3, about line 4353, maps what exists): portal tasks per LG/Samsung row (`priceChange`'s third count `tasks`), `/portal` with an audited tick (`portalDone`, `portal.done`), the `samsungWait`/`samsungUs`/`portalBack` notes, admin.md "Prices", web.md's `LABLO_WEB_PRICES` fallback lines. `test:admin` 161, `e2e:admin` 8/8, mutation 19/19 (`artifacts/524/`).

## Next, in order
1. **94e4** (RELAY.md line about 4354; review lines 8-10 at 4333-4340): `createOrder` writes `WebOrder.amount`/`currency`/`country` (`requestCountry`); `orderPingback` writes `usd` (`REVENUE_PAYMENT`); `startPayment` (`apps/web/src/server/licence.ts:1004-1025`) writes `PaymentStart.country`; `paymentwallPingback` writes `Licence.usd` and `country` (from its `PaymentStart`), `amount`/`currency` only if the pingback carries the paid currency; `purchaseLicence` reads the invoice's `Price` and `OrderCurrencyID` (`samsung-dpi.ts`, lenient: odd or missing → null) into `Licence`, `country` from the request, `usd` null; the refund-first order and the upsert's country (review line 8). The desk's order and licence pages show them. The privacy text in en/ar/fr/es (`packages/protocol/src/legal-en.ts:193` and its siblings, release gate, a counsel line in omar-checklist). `database.web.test.ts`'s column pins already cover the columns (94e1 made them). Then `verify:web` + `verify:admin` (94e3 left `verify:web` to here), the production migration pre-flight (read-only counts of `Licence`, `WebOrder`, `PaymentStart`, `PaymentIssue`; check Neon allows `CREATE EXTENSION btree_gist` for `neondb_owner`; fallback: the write-time overlap check alone), `prisma migrate deploy` on production before the merge, a schema query, then the PR (CLAUDE.md "Definition of done" item 2's `relay.py pr` line). Likely 2 legs: split if the context check comes before the PR.

## Open items for Omar (carry forward, unchanged)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project** (admin.md "The seal key" step 3). Counsel reviews "Every code we make is also kept encrypted".
- Once 94e merges, prices go in the panel instead of `LABLO_WEB_PRICES`; optional Paymentwall custom pingback parameter for the paid currency (else LG purchases keep only USD).
- Earlier, unchanged: admin work 94f (3-4 legs), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 525 is next.

## Choices to tell Omar (none needs his word)
- 524: each LG or Samsung row a price adds makes a portal task, a price test's return too; a task whose price ended or was cancelled before its tick leaves the list. The Samsung warning counts three calendar months in Cairo days from the key's last ticked task (the month's last day when shorter), against the new price's start. Ending a store price whose task is ticked warns that the portal still holds it. The portal links are the merchant areas' front doors (`https://www.paymentwall.com/`, `https://dpi.samsungcheckout.com/`, in `apps/admin/src/ui/words.ts`): Omar may want deeper links once he signs in.
- 523: a new website or LG price is refused while its floor is above two-thirds of its US dollars (One ≥ US$4.50, Home US$7.50, Upgrade US$3.00 with the built-in floors); Samsung prices have no floor. A price for a period inside a longer one returns by itself. A scheduled price inside a new price's period is refused until cancelled. The copy from `LABLO_WEB_PRICES` takes one typed rate per non-USD currency and runs only while the book has no website price. The panel's times are Cairo time.
- 522: a Paymentwall payment under its floor, or with no plain amount, is answered 400 and kept as an `under_floor` payment issue (once per ref; not for test pingbacks).
- 521: in book mode a country's QR-only or lock rule applies even without prices of its own. `/buy` may show a price up to 60 s old; the order and the TV's QR charge the book's current row.
- 519: the first production code made after 94d's deploy should carry key id `MqIhVhVW33M` (`node <wt>/artifacts/519/prod-94d.cjs "D:/My Secrets/Lablo/production.env" <wt> after`).

## Gotchas still to keep in mind
- `licence.ts` → `price-book.ts` → `sale.ts` → `licence.ts` is a cycle, harmless while `sale.ts` and `price-book.ts` use no `licence.ts` export at load time.
- Web tests that set `PriceFloor` or book rows must `resetPriceBook()` before and after.
- `prices.admin.test.ts` wipes every price table (and `PortalTask`) before each test; a new admin test file writing them must not run beside it.
- The walk's recovery codes: 94e2/94e3's test uses `recovery[6]`; `recovery[7]`-`[9]` are free.
