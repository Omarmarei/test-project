# Lablo IPTV: relay leg 518 opening prompt (written 2026-12-13 by leg 517)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Local commits, not pushed (no PR since PR #27): legs 514-516's 94d1/94d2 commits, leg 517's `10ed3680` (archive), **`00ae6cae` (94d3 partial: CSV, cards, reviewer kit, walk)** and this handover's commit. `git status` clean apart from gitignored `artifacts/` (`artifacts/517-tools/` logs; `artifacts/mutate94d3.py` the mutation runner, 8/8 killed).
- Migration `20261213120000_voucher_batches` is still test-only; 94d3's rotation adds its grants there. The local dev database applied an older copy: reset it or run the new GRANTs by hand before relying on it (test databases are fresh each run).

## Next, in order
1. **Finish 94d3** (RELAY.md: grep `Left for 94d3`; the step is at about 4282-4289, its rules at 4236-4252, review line 4 at 4257). Left, in order: (1) **the rotation**: a desk write `reseal` on `/batches` (preview count, step-up, audited) that re-seals each unused code and each unpaid or unredeemed order's code from the old key to the `current` one, `WHERE` the seal is still the old string, repeating until none; the grants (`Voucher` `UPDATE("sealedCode", "sealKeyId")`, `WebOrder` `UPDATE("adminSealedCode", "adminSealKeyId")`) in the 94d migration and `DESK_GRANTS` pairs in `apps/web/test/admin-role.web.test.ts`; check whether `VoucherBatch.sealKeyId` was dropped in 94d1 (review line 4 says drop it); tests: every unused code moves and used ones stay, a lost key's reveal, redeem unchanged. (2) **the velocity flag** in `apps/web/admin/watch.ts:11` with its threshold and test; the walk counts 8 threshold rows (`walk.spec.ts`, test 6), so it becomes 9. (3) admin.md: the seal key, the reveal and the rotation. (4) The new action bumps `apps/admin/test/actions.admin.test.ts:177` (44) and `guarded-exports.test.ts`'s `POLICIES`.
   - Build on: `apps/admin/src/server/reveal.ts` (`revealCode`, `panelSealKeys`), `batch-export.ts` (`opened`: the open-and-hash-check model), `desk-writes.ts` (`MAKE`, `BATCH_CLOSE`, `WriteSpec` 135, `DESK_WRITES` ~510), `apps/web/admin/batches.ts`, `apps/web/src/server/admin-seal.ts` (the config and `current`), `apps/admin/test/seal-keys.ts` (`PROD_PAIR`, `OLD_PAIR`, `TEST_SEAL_CONFIG`), `apps/web/src/server/reissue.ts:113-114`.
2. Then one PR for all of 94d. Before it opens: `pnpm admin:seal-key --out "D:/My Secrets/Lablo/admin-seal-key.json"` on this PC, add the printed entry to `config/admin-seal.json`'s `production`, commit it; the production migration pre-flight, `prisma migrate deploy` on production before the merge, a schema query after.
3. **Step 97** (RELAY.md: grep `^- \[ \] 97.`): right after 94d's PR merges, before 94e, as its own PR.

## Open items for Omar (carry forward)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project once 94d merges; counsel reviews "Every code we make is also kept encrypted".
- Earlier, unchanged: admin work 94e and 94f (3-4 legs each), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup. Also open: the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, `LABLO_WEB_PRICES`, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es, and Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 518 is next.

## Choices to tell Omar (none needs his word)
- The cards print only the codes that still redeem; the CSV has every code with its state. A code that can't be opened (made before sealing, key gone) has an empty code and says why.
- The reviewer kit makes two batches (a lock code and a Home code, 5 uses each, no redeem-by date); close them after the review.
- The CSV and cards are plain links that need a step-up from the last 5 minutes; without one the browser shows the panel's refusal (403).
- From 94d2: closing a code or batch fills its uses and stamps `closedAt`; "Codes with no batch" also lists a website order's old code that a reissue replaced; a past redeem-by day is refused at the form.

## Gotchas found this leg (also in memory)
- Playwright's extra HTTP headers aren't sent on a download request: the walk fetches the CSV with `page.request.get` (gate log `admin gate 403 missing` = this).
- `pnpm test:admin -- <file>` runs every admin file; for one file use `pnpm exec vitest run -c vitest.admin.config.ts <file>`.
