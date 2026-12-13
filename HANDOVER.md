# Lablo IPTV: relay leg 526 opening prompt (written 2026-12-13 by leg 525)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `742279b4` (94e4a), pushed; main is `3556beba`. `git status` clean apart from gitignored `artifacts/`. Lablo-docs at `9a9a924` (pushed).
- No open PR. 94e (94e1-94e4) ships as ONE PR, the production migration before its merge.

## Next, in order
1. **94e4, the rest** (RELAY.md line 4355, "Partial (leg 525)": what is done, file by file; read only that note and the step line 4354 above it):
   - `pnpm verify:web` (test:web whole, build:web, e2e:web; `/privacy` now has 17 sections, so a web legal spec may pin a count). Then `pnpm build:tv` (the legal text sits in `settings.js`: check its budget line in the log) and `pnpm e2e -- e2e/about.spec.ts` (privacy pages 16 → 17; memory: `pnpm e2e -- f` runs ALL, pass the spec path the way that memory says).
   - The production migration, auto (CLAUDE.md "Definition of done" item 3): read-only pre-flight on Neon (counts of `Licence`, `WebOrder`, `PaymentStart`, `PaymentIssue`; `SELECT name, installed_version FROM pg_available_extensions WHERE name = 'btree_gist'` and whether `neondb_owner` may create it), a rolled-back dry run, `prisma migrate deploy` on production BEFORE the merge, then a schema query (the four tables, the EXCLUDE `PriceBook_no_overlap`, the purchase columns). Fallback if Neon refuses `btree_gist`: say so as needs-you (the write-time overlap check alone is the plan's fallback, but dropping the EXCLUDE changes the migration).
   - The PR (CLAUDE.md item 2's `relay.py pr` line, `--min-checks 20`). Its 3 riskiest changes: the Paymentwall pingback's type-0 write became a raw upsert (ON CONFLICT fills a refund-first row's columns, `WHERE householdId` matches); the price-book migration with `btree_gist` and column grants; the first live `web` row opens the sale on lablo.net.
   - After the merge notice: the live check (health, `/buy` still 404 while the book has no `web` row, `/privacy` shows "What a purchase cost"), tick 94e4 and 94e, log it.

## Open items for Omar (carry forward)
- New (leg 525): Paymentwall's two optional custom pingback parameters `PAID_AMOUNT` and `PAID_CURRENCY` (omar-checklist, under the prices item); counsel to confirm the new privacy section "What a purchase cost" ("only for our accounts and tax returns").
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project** (admin.md "The seal key" step 3). Counsel reviews "Every code we make is also kept encrypted".
- Once 94e merges, prices go in the panel instead of `LABLO_WEB_PRICES`.
- Earlier, unchanged: admin work 94f (3-4 legs), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 526 is next.

## Choices to tell Omar (none needs his word)
- 525: a Paymentwall licence's local price comes from `PAID_AMOUNT`/`PAID_CURRENCY` when Paymentwall sends both, else from the TV's QR (the price its widget signed, kept on the household's payment start); LG's own form signs none, so a new start clears a QR's price. A start's country is the TV's geo country; a QR replaces it with the phone's. Samsung's licence keeps its list `Price` (before promotions) in `OrderCurrencyID`, read leniently: an odd value keeps nothing and never fails the purchase. The dollars are rounded to the cent. The desk shows a dash for "not told", with a note under every licence table.
- 524 and earlier: unchanged (RELAY.md's progress rows 520-524).

## Gotchas from this leg (not yet in memory)
- The mutation runner `artifacts/525/mutate94e4.py` holds per-file vitest commands with `-t` filters (web config for `*.web.test.ts`, root config for `samsung-dpi.test.ts`, admin config for the desk): copy its shape.
- `licence.ts` → `price-book.ts` → `sale.ts` → `licence.ts` is still a cycle; `purchase-price.ts` imports nothing, so both sides use it safely.
