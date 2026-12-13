# Lablo IPTV: relay leg 517 opening prompt (written 2026-12-13 by leg 516)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Local commits, not pushed (no PR open since PR #27): legs 514-515's 94d1 commits, leg 516's `33e637fa` (archive), **`fae787c0` (94d2 done)** and this handover's commit. `git status` clean apart from gitignored `artifacts/` (`artifacts/516-tools/` holds this leg's logs; `artifacts/mutate94d2.py` the mutation runner).
- Migration `20261213120000_voucher_batches` is still test-only and grew in 94d2 (4 GRANT lines). The local dev database applied the older copy: run those GRANTs by hand or reset it before relying on the dev DB (test databases are fresh each run).

## Next, in order
1. **94d3. CSV, cards, the reviewer kit, rotation and the velocity flag** (RELAY.md 4282-4286). Read first: the rules at 4236-4252, review lines 4, 5, 11, 12 (4253-4266), the "Not checked by the review" line (plain `<a>` links for CSV and cards, no prefetch), and 94d2's "Done (leg 516)" note (grep `Done (leg 516)`).
   - What 94d2 left to build on: `apps/web/admin/batches.ts` (`batchDesk`, `batchCodes`, `makeBatch`, `BATCH_MAX`); the panel's `apps/admin/src/server/reveal.ts` (`revealCode`, `panelSealKeys`; the opened code's hash check is the model for CSV and cards); desk writes `make`/`batchClose` in `desk-writes.ts`; pages `apps/admin/src/app/batches/page.tsx` and `batch/[id]/page.tsx`; words in `apps/admin/src/ui/words.ts` (`batches`, `batch`, `reveal`). Test harness: `apps/admin/test/batches.admin.test.ts` (mocks `panelSealKeys` via `live.keys`).
   - The walk (`apps/admin/e2e/walk.spec.ts`) must make a batch, reveal a code with step-up and download the CSV: 94d2's pages are not yet walked in a browser.
   - A new action bumps `actions.admin.test.ts`'s count (44 now) and `guarded-exports.test.ts`.
2. Then one PR for all of 94d. Before it opens: `pnpm admin:seal-key --out "D:/My Secrets/Lablo/admin-seal-key.json"` on this PC, add the printed entry to `config/admin-seal.json`'s `production`, commit it; the production migration pre-flight, `prisma migrate deploy` on production before the merge, a schema query after.
3. **Step 97** (RELAY.md 4293): right after 94d's PR merges, before 94e, as its own PR.

## Open items for Omar (carry forward)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project once 94d merges; counsel reviews "Every code we make is also kept encrypted".
- Earlier, unchanged: admin work 94d3 (1 leg), 94e and 94f (3-4 each), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup. Also open: the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, `LABLO_WEB_PRICES`, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es, and Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 517 is next.

## Choices to tell Omar (none needs his word)
- Closing a code or a batch fills its uses (as the CLI's revoke always did) and now also stamps `closedAt`; the batch page says a closed code shows all its uses taken. A batch close leaves the licences its codes gave.
- "Codes with no batch" also lists a website order's old code that a reissue replaced (no field tells them apart).
- A batch's redeem-by day that has already ended is refused at the form (`past-date`).
