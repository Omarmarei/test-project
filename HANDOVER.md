# Lablo IPTV: relay leg 531 opening prompt (written 2026-12-13 by leg 530)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `68ce47ad` (94f3 ticked), all pushed. `git status` clean apart from gitignored `artifacts/`. Lablo-docs unchanged at `8763abc`.
- **No PR is open.** 94f2-94f6 go out together as PR B (opened by 94f6). Migration `20261215100000_daily_stat` is **not in production**: 94f3 added no column; later parts may still extend it; it goes to production (pre-flight, `migrate deploy`, schema query) before PR B merges.

## Next, in order
1. **94f4. Sales and trials, and the licences page** (RELAY.md line 4411; review lines 4 and 5 at 4382-4383; "Rules for every part" 4371-4376). Start from: `apps/web/admin/home.ts` (94f3's `dayTotals` SQL and the Cairo-day ranges to reuse for "today live"), `apps/web/src/server/daily-stats.ts` (`DAILY_METRICS`, keys `channel|product|country|currency`, `writeDay` 136-225), `apps/web/src/server/cairo-day.ts` (`cairoDay`, `cairoDayStart`, `addDays`, `weekOf`), `apps/web/src/server/licence.ts` (`tokenFor` ~507, `lockFromOf` 482-486: pull out a pure `licenceStateAt`, review line 4), panel pattern `apps/admin/src/app/page.tsx` + `apps/admin/src/server/home.ts`, test pattern `apps/admin/test/home.admin.test.ts` (seeds in 2032, `mine`/`seeded` filters for the shared database), walk `apps/admin/e2e/walk.spec.ts` (last test "the home", recovery code index 7 used; next is 8).
2. Then 94f5 (line 4412), 94f6 (4413, with PR B; it now also writes `samsung_cancelled` from a daily Samsung invoice re-read, see the line).

## Open items for Omar (carry forward)
- Leg 529: counsel line for the privacy text's "Daily totals" section, in omar-checklist.
- Leg 527: "Samsung refunds to apply": (a) both (recommended, built: the home lists desk-refunded Samsung licences and `samsung_cancelled` issues), (b) only Samsung's cancellations, (c) only panel refunds still to cancel at Samsung. The VAT export's columns: his accountant (a note).
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b); the redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged: 94g (3-4 legs), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines and 94f2's "Daily totals" in fr/es/ar), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 531 is next.

## Gotchas (not in memory)
- 94g's split and review should be its own leg's whole first half (leg 527).
- Leg 530's mutation helper to copy: `artifacts/530/mutate94f3.py` (web and admin vitest commands side by side; grep `KILLED|SURVIVED|^    × ` to read each kill). The admin e2e needs `pnpm build:admin` first after any panel change; the walk takes about 3 minutes.
- `DailyCounts.mailsToday` is gone: it is `mail.today` now (with `day`, `dayCap`, `monthCap`); `DailyDeps` needs `services` and `config` (tests pass `bundledConfig()`).
