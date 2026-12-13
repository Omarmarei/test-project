# Lablo IPTV: relay leg 515 opening prompt (written 2026-12-13 by leg 514)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- **PR #27 (95h) merged** `c4e7dd85` at 02:06 Cairo, checked live (Vercel `success` on lablo and lablo-admin, health 200, repo private). The read-only count showed no production `Trial` row since its CI: 95h ticked. Worktree merged with `origin/main`.
- Local commits, not pushed (no PR open): `c9cdc420` (95h's tick), `ff71c431` (step 97 written), `5db78fb8` (**94d1 part 1**), `fc65d6f3` (94d1's partial note and progress row), and this handover's commit. `git status` clean apart from gitignored `artifacts/` (`artifacts/514-tools/` holds this leg's patch scripts and logs).
- **The local dev database has migration `20261213120000_voucher_batches`** (test-only). The main checkout's drift check would see it as an extra migration until 94d merges.

## Next, in order
1. **94d1, what is left** (RELAY.md: grep `Partial (leg 514)` and read that line and the "Left, in order" line under it; the Review lines just above 94d1, grep `Review (leg 513`). The seven items:
   1. `ADMIN_SEAL_KEYS`, optional, in `apps/admin/src/server/env.ts` (review line 2).
   2. `pnpm admin:seal-key`.
   3. The panel's reissue seal, tested as `lablo_admin` in `desk-writes.admin.test.ts`.
   4. The privacy line in four languages, through the release gate.
   5. The old-engine stand-in.
   6. The mutation list, written first.
   7. Three omar-checklist §2 items.

   The code to build on is `apps/web/src/server/admin-seal.ts` (`panelSeal`, `adminSealConfig`, `sealsAsProduction`) and `packages/crypto/src/admin-seal.ts`. The dev secret is in `apps/web/test/admin-seal-dev.ts` (`DEV_SEAL_SECRETS`, `devOpened`).
2. Then **94d2** and **94d3** (same RELAY block). One PR for all of 94d. Before it opens: production migration pre-flight, `prisma migrate deploy` before the merge, a schema query; and the production seal key committed (`pnpm admin:seal-key` on this PC, the secret to `D:/My Secrets/Lablo/`).
3. **Step 97** (RELAY.md: grep `97. \*\*Sync pull`): right after 94d's PR merges, before 94e, as its own PR. Omar's decision is to move the sync pull and the backup gap from 5 to 30 minutes.

## Open items for Omar (carry forward)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The final count is in the checklist: no new row since PR #27. Also: should the redeem-by day end anywhere on earth (a, built) or in Cairo (b)?
- From 94d1: setting `ADMIN_SEAL_KEYS` on the panel's Vercel project, and counsel's review of "generated codes kept encrypted". Not yet in omar-checklist: item 7 above adds them.
- Earlier, unchanged: admin work 94d (2 more legs), 94e and 94f (3-4 each), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup. Also open: the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, `LABLO_WEB_PRICES`, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es, and Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 515 is next.

## Choices to tell Omar (none needs his word)
- A process seals as production when it runs on Vercel **or** when its `DATABASE_URL` is not on this machine. That way the licence CLI run against Neon from his PC never stores a dev-key seal. With no production key listed yet, production stores codes hash-only.
- A redeem-by date is stored as the end of that day anywhere on earth (the next day, 12:00 UTC). A TV that already redeemed a code keeps getting its token after the date.

## Gotchas found this leg
- A CHECK like `"batchId" IS NOT NULL AND "index" >= 1` passes a NULL `index`, because a CHECK that evaluates to NULL counts as passed. Write `"index" IS NOT NULL` as well.
- `prisma migrate dev` refuses to run in a leg (the environment is non-interactive). Instead: write `migration.sql` from `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, then `prisma migrate deploy` on the dev database. To redo an edited migration: `prisma db execute --file .../reverse.sql`, then `deploy` again.
- The database test's name guard flags `sealKeyId` and `adminSealKeyId` as secret-like. They are listed there as exceptions.
- Editing files while `pnpm test` runs gave one false failure: the catalog test read `es.ts` before the edit and `en` after. Re-run the file alone.
