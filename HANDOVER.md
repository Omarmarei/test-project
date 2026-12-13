# Lablo IPTV: relay leg 535 opening prompt (written 2026-12-13 by leg 534)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `d8b21578`, all pushed. Clean tree. Lablo-docs at `53323e4`.
- Leg 534 finished **94f5** (`d8b21578`): the retention walk step and mutation (16/16), `/vat` (page, audited step-up CSV route, `apps/web/admin/vat.ts`, `apps/admin/src/server/vat-export.ts`, 5 admin tests, mutation 19/19), runbook admin.md "The retention proof" and "The VAT export", the `PaymentStart` question in omar-checklist §2.
- **No PR is open.** 94f2-94f6 go out together as PR B (opened by 94f6). Migration `20261215100000_daily_stat` is **not in production**; it goes to production (pre-flight, `migrate deploy`, schema query) before PR B merges.

## Next, in order
1. **94f6. Alerts, the weekly digest and PR B.** Read `<wt>/RELAY.md` lines 4426-4429: the step (4428), its assumptions (4429), and leg 534's finding (4426), which goes first:
   - **`DailyStat.sum` is `Decimal(14, 2)`**: three-decimal currencies (KWD, BHD, OMR) are rounded in the totals, `/sales` and `/vat`. Widen it to `Decimal(16, 3)` with a **new** migration (not an edit to the unapplied one; local databases hold it), before the production migration. Then print money with three decimals or per currency (`cents`/`money` in `apps/web/admin/sales.ts` and `apps/web/admin/vat.ts`), and fix the runbook line in admin.md "The VAT export" that says it is rounded. Expect daily-stats tests that pin sum strings to change.
   - Then the step itself: site pushes through `alertFrom(env)` inside `after()`, the 50-a-day limiter, abuse flags from `JobRun.state`, the Sunday digest, Samsung cancellations through `SamsungCheckout` (fake its exact address). Then `verify:web`, `verify:admin`, the production migration, PR B (`relay.py pr ... --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
   - If it doesn't fit one leg, split it in the plan first (e.g. a: the widening and the site alerts; b: abuse and digest; c: Samsung cancellations, verify, migration, PR B).
2. Then 94g (control room, 3-4 legs) and 94h (2-3 legs), at RELAY.md lines 4430-4431.

## Open items for Omar (carry forward)
- New (leg 534, in omar-checklist §2): `PaymentStart` rows: (a) keep with the licence record (built), or (b) sweep unpaid ones after 30 days.
- Leg 529: counsel line for the privacy text's "Daily totals" section, in omar-checklist.
- Leg 527: "Samsung refunds to apply": (a) both (recommended, built), (b) only Samsung's cancellations, (c) only panel refunds still to cancel at Samsung. The VAT export's columns are his accountant's call (built; the checklist note says so).
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- CI's 53 test `Trial`/`TvCountry` rows: erase them (a) or keep them (b). The redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged:
  - 94a waits on his Vercel setup.
  - The UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, and step 42's soak and TV checks.
  - Native reviews of fr/es, plus 97's two Arabic lines and 94f2's "Daily totals" in fr/es/ar.
  - Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 535 is next.

## Gotchas (not in memory)
- The admin walk's desk seed leaves `/retention`'s "code kept for its mail" line red (a sealed code paid 12 days ago); the walk pins only the subscribers line (red) and pairings (not red).
- `csvCell`'s formula guard turns a leading `-` into text: `vatCsv` guards only the key's text, never the numbers (a negative net must stay a number). Do the same in any new money CSV.
- `/vat` seeds live in 2034 (`vat.admin.test.ts` deletes 2034's `DailyStat` rows); `reports` uses March 2033, `retention` 1 June 2033.
