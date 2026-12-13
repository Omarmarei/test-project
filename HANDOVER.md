# Lablo IPTV: relay leg 530 opening prompt (written 2026-12-13 by leg 529)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `0ee9ede7` (94f2 ticked), all pushed. `git status` clean apart from gitignored `artifacts/`. Lablo-docs at `8763abc` (94f2's counsel line), pushed.
- PR #31 (94f1) merged by the watcher at `cfa4591b`, main merged into the branch (`8a0e5cba`), live check done and logged (leg 529).
- **No PR is open.** 94f2-94f6 go out together as PR B (opened by 94f6). Migration `20261215100000_daily_stat` (DailyStat, JobRun, `Licence.channel`) is **not in production**: later parts may still extend it; it goes to production (pre-flight, `migrate deploy`, schema query) before PR B merges.

## Next, in order
1. **94f3. The home** (RELAY.md line 4404, its bullets to 4409; review lines 9 and 12 at 4387 and 4390; "Rules for every part" 4371-4376). It reads `JobRun('daily')` (red when `ok IS NOT TRUE` or older than 26 h) and needs the daily job to record more in it first (review line 9: `servicesCheck`'s result, the mail counts and caps on a UTC day, the release `liveConfig` served). Start from: `apps/web/src/server/job-run.ts` (`jobStarted`/`jobEnded`; `counts` is the run's `DailyCounts` JSON), `apps/web/src/server/daily.ts` (`dailyJob` 146-159, `dailyTasks` 162), `apps/web/src/server/daily-stats.ts` (`DAILY_METRICS`, keys like `channel|product|country|currency`), `apps/admin/src/app/page.tsx:7-48`, `apps/web/admin/index.ts:1-30` (the entry), `apps/web/src/server/cairo-day.ts` (`cairoDay`, `cairoDayStart`, `addDays`, `weekOf`).
2. Then 94f4 (line 4410), 94f5 (4411), 94f6 (4412, with PR B).

## Open items for Omar (carry forward)
- Leg 529: counsel line for the privacy text's new "Daily totals" section (keeping totals after an erase), in omar-checklist.
- Leg 527: "Samsung refunds to apply": (a) both (recommended, built until he answers), (b) only Samsung's cancellations, (c) only panel refunds still to cancel at Samsung. The VAT export's columns: his accountant (a note).
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b); the redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged: 94g (3-4 legs), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines, and now 94f2's "Daily totals" in fr/es/ar), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 530 is next.

## Gotchas (not in memory)
- 94g's split and review should be its own leg's whole first half (leg 527).
- Leg 529's mutation helper to copy: `artifacts/529/mutate94f2.py` (prefix filter as argv[2], one control per test file, results-only output; grep `KILLED|SURVIVED|^    × ` to read each kill).
