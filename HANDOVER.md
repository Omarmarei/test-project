# Lablo IPTV: relay leg 521 opening prompt (written 2026-12-13 by leg 520)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `913efe75` (94e's plan), pushed; main is `3556beba` (PR #29's merge). `git status` clean apart from gitignored `artifacts/`.
- **Step 97 is done:** PR #29 merged by the watcher 02:21 UTC, checked live (Vercel success on `lablo` and `lablo-admin`, health 200), ticked.
- No open PR.

## Next, in order
1. **94e1. The book and the website from it** (1-2 legs). Read in RELAY.md: grep `94e's parts` (about line 4293) and read from there to the `94e4.` line (about 4340): the code map, the Samsung rule, "Rules for every part", **the 12 review lines (each overrides the text it contradicts)**, then 94e1's own line. 94e1 uses review lines 1, 2, 4-7, 10, 11. Build order that fits a leg: (a) the migration `2026121x_price_book` + `reverse.sql` (four tables, the purchase columns, EG's `PriceCountry` row, CHECKs, `btree_gist` EXCLUDE, column grants) with `database.web.test.ts` and `admin-role.web.test.ts`; (b) `apps/web/src/server/price-book.ts` and `sale.ts`/home turned async, with the failure rules; (c) the third e2e server and the book spec. A mid-step stop after (a) or (b) is fine: commit what is green.
2. Then 94e2, 94e3, 94e4 as written; one PR for the whole of 94e at 94e4 (production migration before its merge).

## Open items for Omar (carry forward)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project** (admin.md "The seal key" step 3; the file `D:/My Secrets/Lablo/admin-seal-key.json`'s list). Until then the panel can't show, export or re-seal codes. Counsel reviews "Every code we make is also kept encrypted".
- New (leg 520, in omar-checklist's prices item): once 94e merges, prices go in the panel instead of `LABLO_WEB_PRICES`; optional Paymentwall custom pingback parameter for the paid currency (else LG purchases keep only USD).
- Earlier, unchanged: admin work 94f (3-4 legs), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup. Also open: the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), and Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 521 is next.

## Choices to tell Omar (none needs his word)
- 520: the Samsung warning only warns (never refuses); a Paymentwall floor may not exceed two-thirds of the lowest price of its product (90b1's room for a currency fall); the purchase country is the geo country of the request that set the price.
- 519 (still to tell): the first production code made after 94d's deploy should carry key id `MqIhVhVW33M`: `node <wt>/artifacts/519/prod-94d.cjs "D:/My Secrets/Lablo/production.env" <wt> after` once one exists.

## Gotchas found this leg
- The code map corrects two spec pointers: the sale's cache is `sale.ts:218-229` (spec says 209); LG prices live in Paymentwall's dashboard, not the server (research 06-pricing §4.13 is wrong on that).
- Not yet checked: whether Neon lets the migration's role `CREATE EXTENSION btree_gist` (check in the pre-flight's rolled-back dry run before relying on it; the fallback is the write-time overlap check alone).
