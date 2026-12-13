# Lablo IPTV: relay leg 537 opening prompt (written 2026-12-13 by leg 536)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `e0dee65e` (94f6b) → `6f64972e` (94f6a's end) → `68bb5adf` (archive), all pushed. Clean tree. Lablo-docs unchanged at `53323e4`.
- Leg 536 finished **94f6a** (mutation 27/27 killed after one new desk-refund case; runbook web.md "The sale, refund and issue pushes") and did **94f6b** (`apps/web/src/server/daily-pushes.ts`: the daily job's new-watch-flag push and the Sunday digest, state in `JobRun.state`; mutation 21/21). Both ticked in RELAY.md with "Done (leg 536)" notes.
- **No PR is open.** 94f2-94f6 go out together as PR B (opened in 94f6c). Neither `20261215100000_daily_stat` nor `20261216100000_daily_stat_three_decimals` is in production yet.

## Next, in order
1. **94f6c** (grep `94f6c. Samsung cancellations` in `<wt>/RELAY.md`; the full text is the long `94f6.` line right under it, "Samsung cancellations (review line 14...)"):
   - The daily job re-reads, through `SamsungCheckout`, the invoices of Samsung licences bought in the last 30 days (at most 200 a run) and writes `PaymentIssue` kind `samsung_cancelled` for a cancelled one (the panel's home lists `red-samsung-cancelled` since 94f3). Tests fake Samsung's exact address. A natural place: a task in `dailyTasks` (`apps/web/src/server/daily.ts`, before the totals), within `budgetMs`, its failure ending only it (like `blobSweep`). Consider pushing a new `samsung_cancelled` issue through `PaymentAlerts` only if it fits; the step doesn't ask for it.
   - Then `pnpm verify:web`, `pnpm verify:admin` (never beside another admin test run), the touched e2e, the whole `pnpm test`/typecheck/lint/`build:tv`.
   - The production migrations (pre-flight read, `prisma migrate deploy`, schema query) before PR B merges; then PR B the project's way with `relay.py pr ... --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
   - Live check after the merge: `LABLO_ALERT_NTFY_URL` set on the site's Vercel project? (needed for the pushes; check before calling them live). The first daily run after the deploy sends last week's digest at once (by design, runbook web.md "The daily job's pushes").
2. Then 94g (control room, 3-4 legs) and 94h (2-3 legs).

## Open items for Omar (carry forward)
- Leg 534 (omar-checklist §2): `PaymentStart` rows: (a) keep with the licence record (built), or (b) sweep unpaid ones after 30 days.
- Leg 529: counsel line for the privacy text's "Daily totals" section.
- Leg 527: "Samsung refunds to apply": (a) both (recommended, built), (b) only Samsung's cancellations, (c) only panel refunds still to cancel at Samsung. The VAT export's columns are his accountant's call.
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- CI's 53 test `Trial`/`TvCountry` rows: erase them (a) or keep them (b). The redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged: 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks; native reviews of fr/es, 97's two Arabic lines and 94f2's "Daily totals" in fr/es/ar; Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 537 is next.

## Gotchas (not in memory)
- 94f6b's choices not asked for in the step (say them in PR B's notes): a flag whose household is frozen or TV blocked is remembered but not pushed; the digest's red count includes items the panel closed (the site can't read the panel's database); no separate daily push when the config is under 30 days (the digest says the days left; web.md's config section now says so).
- A desk refund whose preview counts are all 0 (refunded already) runs and changes nothing: `doWrite` has no zero-count refusal for REFUND. Leg 536 pinned that it pushes nothing; any new desk write with a push needs the same case.
- The digest's "Active TVs" is the live count now (`activeTvsSql(now)`), not the week's last day.
