# Lablo IPTV: relay leg 532 opening prompt (written 2026-12-13 by leg 531)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `e5b5f5f2` (94f4's partial note) and `a5c5250c` (94f4's code), all pushed. Lablo-docs unchanged at `8763abc`.
- **One uncommitted file, on purpose:** `apps/admin/e2e/walk.spec.ts` (the new last test, "sales and trials with a period picked, and the licences page filtered (step 94f4)", recovery code index 8, screenshots 24-25). Written and typechecked, never run.
- **No PR is open.** 94f2-94f6 go out together as PR B (opened by 94f6). Migration `20261215100000_daily_stat` is **not in production**; 94f4 added the metric `orders` to its `DailyStat_metric` CHECK. It goes to production (pre-flight, `migrate deploy`, schema query) before PR B merges.

## Next, in order
1. **Finish 94f4.** Read RELAY.md's 94f4 entry: grep `94f4. Sales and trials`. The two sub-bullets under it, "Partial (leg 531)" and "Left, in order", say what was built and what is left:
   - (1) `pnpm build:admin`, then `pnpm e2e:admin`. Read screenshots 24-25, fix the walk if needed, then commit it.
   - (2) Write the mutation list first, then run it. Copy leg 530's `artifacts/530/mutate94f3.py` and adapt it: web `apps/web/test/licence-state.test.ts` + `daily-stats.web.test.ts`, admin `apps/admin/test/reports.admin.test.ts`.
   - (3) Write admin.md's "Sales and trials" and "Licences" sections.
   - (4) Tick the step and add a progress row.
   - Code: `apps/web/admin/sales.ts`, `apps/web/admin/licences.ts`, `apps/web/src/server/licence.ts` (`licenceStateAt` and its neighbours, after `ruleInputOf`), `apps/web/src/server/daily-stats.ts` (`LIVE_METRICS`, `liveMetricSql`, `liveRows`).
2. Then 94f5 (RELAY.md, grep `94f5. App health`), then 94f6 (`94f6. Alerts`, with PR B).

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
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 532 is next.

## Gotchas (not in memory)
- 94g's split and review take the whole first half of its own leg (leg 527).
- Main-database test seeds must have exactly one owner per `Licence` (CHECK `Licence_one_owner`): a household licence has no `tvIdHash` (put the TV in `coveredTvIdHash`). Set `Seat.seenAt` explicitly: it defaults to the real clock, so seeds in 2033 read as not seen.
- The licences page's per-TV states read every `Trial` in memory. Fine at today's scale; 94h or later may need paging.
