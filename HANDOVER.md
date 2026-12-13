# Lablo IPTV: relay leg 536 opening prompt (written 2026-12-13 by leg 535)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `7b5768ef` (plan notes) → `10c0c66d` → `4b25fdc1`, all pushed. Clean tree. Lablo-docs at `53323e4`.
- Leg 535 split 94f6 into **94f6a / 94f6b / 94f6c** (RELAY.md, grep `94f6 split in three`) and did most of 94f6a:
  - `4b25fdc1`: `DailyStat.sum` → `Decimal(16, 3)` (new migration `20261216100000_daily_stat_three_decimals`), live reads cast to that scale, `mills`/`moneyIn` in `apps/web/admin/sales.ts` (vat.ts uses them).
  - `10c0c66d`: the sale/refund/issue pushes (`apps/web/src/server/payment-alerts.ts`, `alertLater` in licence.ts, the desk refund's push in `apps/admin/src/server/desk-writes.ts` + `apps/web/admin/refund-events.ts`), and `paidAmount` keeps a store's `3.990`.
- **No PR is open.** 94f2-94f6 go out together as PR B (opened in 94f6c). Neither `20261215100000_daily_stat` nor `20261216100000_daily_stat_three_decimals` is in production; both go there (pre-flight, `migrate deploy`, schema query) before PR B merges.

## Next, in order
1. **Finish 94f6a.** Read the "Done (leg 535, partial)" and "Left for 94f6a" lines under 94f6a (grep `Left for 94f6a` in `<wt>/RELAY.md`):
   - the mutation: write the list first (candidates are in the plan line); runner pattern `artifacts/534/mutate94f5c.py` + `runner-tail.py`; the touched tests are `apps/web/test/payment-alerts.test.ts`, `purchase-price.test.ts`, "the pushes" in `licence-paymentwall.web.test.ts`, the last describe in `licence-purchase.web.test.ts` and `buyer-code-mail.web.test.ts`, "the desk refund’s push" in `apps/admin/test/desk-writes.admin.test.ts`, and the KWD cases in `vat.admin.test.ts` / `reports.admin.test.ts`;
   - runbook `docs/runbooks/web.md`: the pushes (what, when, the 50-a-day limit and "more today", `LABLO_ALERT_NTFY_URL` turns them on);
   - tick 94f6a, add its progress row.
2. **94f6b** (abuse pushes from `JobRun.state`, the Sunday digest), then **94f6c** (Samsung cancellations, `verify:web`, `verify:admin`, the touched e2e, both production migrations, PR B with `relay.py pr ... --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). The step text is the long 94f6 line right under the split.
3. Then 94g (control room, 3-4 legs) and 94h (2-3 legs).

## Open items for Omar (carry forward)
- Leg 534 (omar-checklist §2): `PaymentStart` rows: (a) keep with the licence record (built), or (b) sweep unpaid ones after 30 days.
- Leg 529: counsel line for the privacy text's "Daily totals" section.
- Leg 527: "Samsung refunds to apply": (a) both (recommended, built), (b) only Samsung's cancellations, (c) only panel refunds still to cancel at Samsung. The VAT export's columns are his accountant's call.
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- CI's 53 test `Trial`/`TvCountry` rows: erase them (a) or keep them (b). The redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted". The pushes need `LABLO_ALERT_NTFY_URL` on the site's Vercel project (set since 88b? check before PR B's live check).
- Earlier, unchanged: 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks; native reviews of fr/es, 97's two Arabic lines and 94f2's "Daily totals" in fr/es/ar; Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 536 is next.

## Gotchas (not in memory)
- `pnpm test:web -- <files>` ran all 30 web files; use `pnpm --dir <wt> exec vitest run -c vitest.web.config.ts <files>` (same for `vitest.admin.config.ts`).
- The pushes run only with both `later` and `alerts` set; tests pass a fake `alerts` and a `later` that queues tasks, then drain the queue (the answer must come before any push).
