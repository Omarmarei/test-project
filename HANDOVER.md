# Lablo IPTV: relay leg 522 opening prompt (written 2026-12-13 by leg 521)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `d356826e` (94e1's mid-step note), pushed; main is `3556beba`. `git status` clean apart from gitignored `artifacts/`.
- No open PR. 94e ships as ONE PR at 94e4 (production migration before its merge).
- Leg 521's commits: `390d109d` (plan archive), `be08c6b5` (94e1a: migration `20261213130000_price_book`), `c67bb286` (94e1b: `apps/web/src/server/price-book.ts`, `sale.ts` and the two pages async).

## Next, in order
1. **Finish 94e1** (unticked). Read in RELAY.md: grep `Partial (leg 521)` (about line 4345) and the "Left, in order" line under it; review lines 4 and 5 (grep `The book's e2e gets its own server`). Left: (1) a third `next start` in `playwright.web.config.ts` with its own database (not `lablo_e2e`; read how the two existing servers get theirs, `test/web-db.ts:35-47` `E2E_SALE_ENV`), migrated by the e2e setup, plus a new spec (book rows seeded → `/buy` shows them and `/` has its licence section; no `web` row → off) listed in `.github/scripts/e2e-parts.mjs`; update `apps/web/src/home/HomePage.tsx:97`'s comment (names `homeHasPrices`; now `homeSaleOn`). (2) `pnpm build:web`, then locally `apps/web/e2e/buy.spec.ts`, `home.spec.ts` and the new spec (the existing servers must still read the env: their book is empty). (3) The mutation run from the list written there (write the mutant file first). (4) `prisma migrate deploy` on the dev `lablo` database (test-only). Tick 94e1, log it.
2. Then 94e2, 94e3, 94e4 as written in RELAY.md (grep `94e2. The prices page`).

## Open items for Omar (carry forward, unchanged)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project** (admin.md "The seal key" step 3). Counsel reviews "Every code we make is also kept encrypted".
- Once 94e merges, prices go in the panel instead of `LABLO_WEB_PRICES`; optional Paymentwall custom pingback parameter for the paid currency (else LG purchases keep only USD).
- Earlier, unchanged: admin work 94f (3-4 legs), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 522 is next.

## Choices to tell Omar (none needs his word)
- 521: in book mode a country's QR-only or lock rule applies even without prices of its own (it then sells at the `*` price under that rule), per review line 1; the env fallback keeps today's rule exactly. The `/buy` page may show a price up to 60 s old; the order and the TV's QR always charge the book's current row.
- 520: the Samsung warning only warns; a Paymentwall floor may not exceed two-thirds of the lowest price of its product; the purchase country is the geo country of the request that set the price.
- 519: the first production code made after 94d's deploy should carry key id `MqIhVhVW33M` (`node <wt>/artifacts/519/prod-94d.cjs "D:/My Secrets/Lablo/production.env" <wt> after`).

## Gotchas found this leg (not yet in memory elsewhere)
- `priceBook()` reads the database on every `/buy` and `/` render (cached 60 s per process): any web e2e server needs a reachable, migrated database, or `/` shows "without prices" and `/buy` "try later" (never the env after a failed read, by design).
- Still unchecked: whether Neon lets `neondb_owner` run `CREATE EXTENSION btree_gist` (94e4's pre-flight dry run; fallback: the write-time overlap check alone).
