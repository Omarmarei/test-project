# Lablo IPTV: relay leg 519 opening prompt (written 2026-12-13 by leg 518)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Local commits, not pushed (nothing pushed since PR #27): legs 514-517's 94d1-94d3 commits, leg 518's `008ebf3b` (archive), **`1a90bc9f` (94d3 done: rotation, velocity flag, runbooks)** and this handover's commit. `git status` clean apart from gitignored `artifacts/` (`artifacts/518/` logs, `artifacts/mutate94d3b.py`: 12/12 killed).
- **94d (94d1-94d3) is complete and green locally:** lint, typecheck, `pnpm test` (582 files), `test:admin` (142), `admin-role.web.test.ts`, `build:admin`, `e2e:admin` 7/7. Not run locally: `verify:web` (CI's `web` job covers it).
- Migration `20261213120000_voucher_batches` is still test-only (not in production). The local dev database applied an older copy without 94d3's `GRANT UPDATE ("sealedCode", "sealKeyId") ON "Voucher"`; test databases are fresh each run.

## Next, in order
1. **94d's PR** (RELAY.md: grep `94d's parts`, about 4236; the rules' "Production" line and review line 1):
   - `pnpm admin:seal-key --out "D:/My Secrets/Lablo/admin-seal-key.json"` on this PC (it refuses an existing file; pick a new name if one exists). Add the printed entry to `config/admin-seal.json`'s `production` with `current: true`; commit. Then rerun `apps/web/test/admin-seal.web.test.ts` and the admin files that stub `VERCEL=1` (`compliance.admin.test.ts`, `desk-mail.admin.test.ts`): with a production key listed, a process on Vercel now seals with it, so check none assumes production stores no seal.
   - Production migration (CLAUDE.md "Definition of done" item 3, no word needed): the read-only pre-flight, `prisma migrate deploy` on production **before the merge**, then a schema query: the 3 tables' new columns, the CHECKs (`VoucherBatch_kind`, `VoucherBatch_counts`, `Voucher_batch_index`, `Voucher_sealed`, `WebOrder_admin_sealed`) and `lablo_admin`'s grants, 94d3's `Voucher` `UPDATE ("sealedCode", "sealKeyId")` included.
   - Then the PR the project's way (secrets scan with the range form, flip public alone, `gh pr create`, `relay.py pr ... --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`).
   - When merged: the live check (health; a read-only query that any code sealed after the deploy has the production key's id, if one exists yet); tick the PR in the plan.
2. **Step 97** (RELAY.md: grep `^- \[ \] 97.`): right after 94d's PR merges, before 94e, as its own PR.

## Open items for Omar (carry forward)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project once 94d merges (admin.md "The seal key" step 3); counsel reviews "Every code we make is also kept encrypted".
- Earlier, unchanged: admin work 94e and 94f (3-4 legs each), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup. Also open: the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, `LABLO_WEB_PRICES`, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es, and Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 519 is next.

## Choices to tell Omar (none needs his word)
- From 517: the cards print only the codes that still redeem, the CSV every code with its state; the reviewer kit makes two batches (close them after the review); the CSV and cards need a step-up from the last 5 minutes.
- 518: the re-seal is a button on `/batches` › "Seal key"; it moves only codes that still redeem (used-up, closed and refunded ones keep the old seal), and it refuses unless the panel holds the current key's secret, so a code is never sealed to a key the panel can't open.
- 518: the velocity flag fires for 10 or more codes of one batch redeemed within 24 hours of its latest redeem, when that is over half the batch (so the 1-code reviewer kit never fires). Its Act is "Close this batch".

## Gotchas found this leg
- The reseal's setup comes from `panelResealSetup` in `apps/admin/src/server/reseal.ts` (tests mock that module), not reveal's `panelSealKeys`: importing reveal from desk-writes would be a cycle.
- `reseal.ts`'s `refundedAt IS NULL` is redundant while a refund closes the code (no test can kill its removal); it is kept as a guard.
