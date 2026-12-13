# Lablo IPTV: relay leg 534 opening prompt (written 2026-12-13 by leg 533)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `f983d1f9`, all pushed. Clean tree. Lablo-docs unchanged at `8763abc`.
- Leg 533: `d22c3c4e` (archived 3 progress rows), **94f5 part b, the retention proof** (`2f97bd20`), the plan's note (`f983d1f9`).
- **No PR is open.** 94f2-94f6 go out together as PR B (opened by 94f6). Migration `20261215100000_daily_stat` is **not in production**; it goes to production (pre-flight, `migrate deploy`, schema query) before PR B merges. Part b added no migration.

## Next, in order
1. **Finish 94f5.** In RELAY.md, grep `Left now, in order (leg 533)` and read that bullet and the one above it ("Partial (leg 533), part b"). Five items, in order:
   1. Part b's walk step, inside the last walk test (grep `app health over a day picked` in `<wt>/apps/admin/e2e/walk.spec.ts`, ~line 1078; no recovery code is left).
   2. Part b's mutation (list written first; copy `<wt>/artifacts/532/mutate94f5a.py`, which loads `artifacts/532/runner-tail.py`, and replace `MUTANTS`). The plan bullet lists candidate mutants.
   3. Part c, `/vat`: the plan bullet holds the design (keys, the `(all)` dollar row, columns, the route, the audit). Copy `apps/admin/src/server/batch-export.ts` (`csvCell` :105, `exportResponse` :230) and `apps/admin/src/app/batch/[id]/csv/route.ts`; the period logic from `apps/web/admin/sales.ts` (`salesPeriodOf`, `daysOf`) and the stored-days pattern in `apps/web/admin/app-health.ts` :124-152.
   4. Runbook admin.md "Reports", tick 94f5, progress row.
   5. The `PaymentStart` question into omar-checklist §2 (Lablo-docs; push there).
   - Files part b made, if you need them: `apps/web/admin/retention.ts`, `apps/admin/src/app/retention/page.tsx`, `apps/admin/test/retention.admin.test.ts`, `apps/web/src/server/daily.ts` (`blobSweep`).
2. Then 94f6 (grep `94f6. Alerts`, with PR B).

## Open items for Omar (carry forward)
- New (leg 533, to write into omar-checklist): `PaymentStart` rows (a started payment's price and country, maybe never paid) are never swept; kept with the licence record, or swept after 30 days?
- Leg 529: counsel line for the privacy text's "Daily totals" section, in omar-checklist.
- Leg 527: "Samsung refunds to apply":
  - (a) both (recommended, built);
  - (b) only Samsung's cancellations;
  - (c) only panel refunds still to cancel at Samsung.
  - The VAT export's columns are his accountant's call (a note).
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- CI's 53 test `Trial`/`TvCountry` rows: erase them (a) or keep them (b). The redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged:
  - 94g (3-4 legs) and 94h (2-3 legs); 94a waits on his Vercel setup.
  - The UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, and step 42's soak and TV checks.
  - Native reviews of fr/es, plus 97's two Arabic lines and 94f2's "Daily totals" in fr/es/ar.
  - Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 534 is next.

## Gotchas (not in memory)
- The admin test files run one at a time (`vitest.admin.config.ts`: `fileParallelism: false`), so `retention.admin.test.ts` empties whole tables for exact counts. A new admin file that counts across a table can do the same.
- `sweepSync` deletes its rows before their blobs: a failing blob store leaves the rows gone and the blobs behind (`daily.web.test.ts` pins this).
- Main-database test seeds must have exactly one owner per `Licence` (CHECK `Licence_one_owner`); a voucher licence needs its `Voucher` row (FK). `WebOrder` needs `refHash` once paid or refunded.
- `reports.admin.test.ts` seeds sit in March 2033; `retention.admin.test.ts` uses 1 June 2033.
