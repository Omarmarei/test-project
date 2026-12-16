# Lablo IPTV: relay leg 655 opening prompt (leg 654, 2026-12-16)
Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`.

## State
- **PR #67 (98c1) is merged** and the repo is private again; its deploy was being checked when this leg ended. `RELAY pr --run iptv-20261101-214120` shows the result. No other PR is open.
- **98c2 is built, green and NOT committed:** 6 files in `apps/web/src` (`app/buy/page.tsx`, `server/{daily,licence,price-book,sale,samsung-recheck}.ts`) and 6 in `apps/web/test`. It waited only for PR #67. A copy is the run folder's `98c2.patch`.
- Two docs commits (legs 653 and 654) are on the branch, not pushed. Lablo-docs is pushed and clean. No migration and no other deploy in this leg.

## Next, in order
1. **PR #67's live check.** Merge `origin/main` into the branch (the uncommitted files don't clash: main holds the same 98c1 code). On lablo.net, read-only: `/v1/health` all up, `/buy/lost` answers 200, `/privacy?lang=en` says a lost-code link works "for 24 hours". Then tick 98c1 in RELAY.md (line ~1346, its "Left" line), add the log row, and set F27, F28 and F29 to fixed in `Lablo-docs/security/audit-2026-12.md` (the headings, F27's "Fix" line, row 98c1 of "The parts").
2. **Finish 98c2** (RELAY.md, under "98c2. Prices and refunds": what was built, and "Left, in order"):
   - commit the code, scoped (`feat(web): ...`, saying what the code now does);
   - the mutants, list first (model: `artifacts/mutate98c1.py`). What to mutate: `price-book.ts` `leastUsd` and `paymentFloorUsd`; `licence.ts` `seatsCountry`, `householdCountry`, both `floorRefusal` calls and the purchase's `country`; `sale.ts` `createOrder`'s country and `qrHousehold`; `page.tsx`'s model; `samsung-recheck.ts`'s `COALESCE` and its 120 days;
   - the e2e that opens `/buy?h=` (`e2e/licence-phone.spec.ts`, `e2e/licence-phone-api.spec.ts`): not run yet;
   - the docs: runbook web.md (line ~1389 the floor, ~1531 the QR, ~1683 a Samsung purchase's country, ~1737 "Samsung's cancellations"), runbook admin.md line 119 (the floors), ADR-016 lines ~340 and ~391;
   - its PR, armed with `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`, then its live check, and F31 to F33 set to fixed in the audit file.
3. **98d2's last look, after 06:00 UTC:** `SELECT counts FROM "JobRun" WHERE name = 'daily'` on production (read-only; `docs/runbooks/web.md`, "Near a plan's limit", says what `stored` means). Then tick 98d: 98d1 to 98d4 are ticked already.
4. Then 98e1, the website (audit file, `### 98e1`). 98b2 waits for Omar.

**This file, RELAY.md, commits, PR titles, test names and comments say nothing about what was found:** say what the code now does. Everything else goes into the audit file.

## For Omar
- **New, `omar-checklist.md` §2:** when Samsung refunds a buyer, should the licence end by itself (a, recommended) or wait for his Refund button as now (b)?
- **New, before the sale opens:** LG's and the website's prices must be in the panel's price book; payments are measured against them.
- **A test sale on lablo.net needs `PAYMENTWALL_TEST_UNTIL`** set to that day in Vercel, then a deploy (runbook web.md, the Paymentwall item). Nothing to do now.
- **`omar-checklist.md` §2, waiting:** how long a TV may run without reaching lablo.net (two questions, answer like "1a 2a"; 98b2 waits for it); should an owner be able to change their Lablo code (a, b or c); Vercel's firewall rule for the website, and the same for the panel; Cloudflare's rule for the relay; the relay's plan, Free or Workers Paid (a or b); the database's plan (a or b); one look in the website's Vercel log; 78x1's question (a TV whose platform gives no ID).
- **Asked in leg 637, unanswered:** keep the full mutation runs for every step, or only for licence, payment, sync, crypto and data code? His rule of 2026-12-03 (keep full) holds until he answers.
- **For his lawyer** (`omar-checklist.md` §3): the consent texts, four questions, and whether the privacy text should mention the relay's count of an address's use. A TV release is refused until they are answered. (98c1 changed one sentence of the privacy text: the lost-code link's time, now 24 hours.)
- **For the native reviewers** (step 46, 84h): 96z's listing copy and the names «مصادر الدليل», "Sources du guide", "Fuentes de la guía".
- His older items: `git show bf94c12b:HANDOVER.md`.

## The riskiest changes in 98c2 (for its PR)
1. A payment under two-thirds of its country's price in the book gives no licence and becomes a payment issue with a push. A buyer whose country our server reads differently from Paymentwall could be refused; support then applies it by hand.
2. The QR's page and order show the TV's country's price, even when the phone is in another country.
3. The reports count a Samsung sale under its store's country, not the country of the TV's address.
