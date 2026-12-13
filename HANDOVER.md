# Lablo IPTV: relay leg 533 opening prompt (written 2026-12-13 by leg 532)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `6c72bbb7`, all pushed. Clean tree. Lablo-docs unchanged at `8763abc`.
- Leg 532 finished **94f4** (`cfdf9927` walk step, `dfae1870` mutation 37/37 + runbook, ticked) and **94f5 part a, app health** (`496a9d82`).
- **No PR is open.** 94f2-94f6 go out together as PR B (opened by 94f6). Migration `20261215100000_daily_stat` is **not in production**; it goes to production (pre-flight, `migrate deploy`, schema query) before PR B merges. 94f5a added no metric.

## Next, in order
1. **Finish 94f5.** In RELAY.md, grep `94f5. App health` and read that entry with its four sub-bullets ("Pairing outcomes", "Partial (leg 532)", "Left, in order", "For 94g's walk").
   - (b) `/retention`. (c) `/vat` CSV, audited like `batch.csv`.
   - **Read `<wt>/artifacts/532/94f5-map.md` first** (gitignored, in the worktree). It is the code map an Explore agent built: every retention constant, sweep function, table and column, where each sweep runs (route only: backups, sync, pairs), the `JobRun` record, the CSV export pattern, and the DailyStat key layouts for the VAT rows. Don't search again.
   - Review line 13 (RELAY.md, grep `Pairing outcomes come from telemetry only`) adds items to the retention proof: the phone file's 24 h, the lost-code link's 60 min, the remote codes, and `PaymentStart`.
   - Patterns to copy: `apps/web/admin/app-health.ts` (reuses `salesPeriodOf`/`daysOf`), `apps/admin/src/app/app-health/page.tsx` (period form, `.admin-filters`), and the app-health tests at the end of `apps/admin/test/reports.admin.test.ts`.
   - **Walk:** add retention and VAT **inside** the last walk test, "app health over a day picked (step 94f5)", in `apps/admin/e2e/walk.spec.ts`. It uses recovery code 9, the last one.
   - Mutation runner: `artifacts/532/mutate94f5a.py` loads `artifacts/532/runner-tail.py`. Copy it and replace `MUTANTS`.
   - Then runbook admin.md "Reports", tick 94f5, progress row.
2. Then 94f6 (grep `94f6. Alerts`, with PR B).

## Open items for Omar (carry forward)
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
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 533 is next.

## Gotchas (not in memory)
- 94g's split and review take the whole first half of its own leg (leg 527).
- Main-database test seeds must have exactly one owner per `Licence` (CHECK `Licence_one_owner`). Set `Seat.seenAt` explicitly.
- The panel's report pages read every `Trial` in memory (licences totals). Fine at today's scale.
- `reports.admin.test.ts` seeds sit in March 2033 (`NOW` = 9 March 2033, 12:00 Cairo). `clear()` wipes 2033's `DailyStat` and the listed TVs before each test. Active-TV counts in the shared main test database need deltas (other files' TVs).
