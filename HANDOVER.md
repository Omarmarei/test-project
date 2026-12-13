# Lablo IPTV: relay leg 516 opening prompt (written 2026-12-13 by leg 515)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- Local commits, not pushed (no PR open since PR #27): leg 514's `c9cdc420`, `ff71c431`, `5db78fb8`, `fc65d6f3`, `ab750a95`; leg 515's `c3c500ff` (archive), **`c6e89678` (94d1 done)** and this handover's commit. `git status` clean apart from gitignored `artifacts/` (`artifacts/515-tools/` holds this leg's logs; `artifacts/mutate94d1.py` the mutation runner).
- The local dev database has migration `20261213120000_voucher_batches` (test-only). The main checkout's drift check sees it as an extra migration until 94d merges.
- Lablo-docs `d91c554` (pushed): omar-checklist §2 has the panel's code-key item and counsel's line.

## Next, in order
1. **94d2. Batches, tracking and the reveal in the panel** (RELAY.md 4276-4279). Read first: the code map and rules at 4236-4252, the review at 4253-4266 (lines 7, 8, 10, 12 are 94d2's), and 94d1's done notes (grep `Partial (leg 514)` and `Done (leg 515)`).
   - What 94d1 left to build on: `apps/web/src/server/admin-seal.ts` (`panelSeal`, `adminSealConfig`); `packages/crypto/src/admin-seal.ts` (`openAdminSeal` → `code` or `malformed`/`no-key`/`corrupt`); the panel's keys are `readAdminEnv(...).sealKeys` (`apps/admin/src/server/env.ts`, empty while `ADMIN_SEAL_KEYS` is unset: the reveal says the key isn't set). Opening happens only in `apps/admin`, never under `apps/web` (a grep test). Test keys: `apps/admin/test/seal-keys.ts` (`DEV_PAIR`, `TEST_SEAL_CONFIG`, `sealSecret`, `devOpened`).
   - `makeBatch` seals before its transaction and caps a batch at 500 (review 10). The CLI's make already writes a batch row named "Made with the CLI" (`apps/web/admin/licence-admin.ts:61`).
2. **94d3** (RELAY.md 4280-4285). Then one PR for all of 94d. Before it opens: run `pnpm admin:seal-key --out "D:/My Secrets/Lablo/admin-seal-key.json"` on this PC, add the printed entry to `config/admin-seal.json`'s `production`, and commit it; the production migration pre-flight, `prisma migrate deploy` on production before the merge, a schema query after.
3. **Step 97** (RELAY.md 4291): right after 94d's PR merges, before 94e, as its own PR.

## Open items for Omar (carry forward)
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- New from 94d1 (in omar-checklist §2): set `ADMIN_SEAL_KEYS` on the panel's Vercel project once 94d merges; counsel reviews "Every code we make is also kept encrypted".
- Earlier, unchanged: admin work 94d (2 more legs), 94e and 94f (3-4 each), 94g (3-4), 94h (2-3); 94a waits on his Vercel setup. Also open: the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, `LABLO_WEB_PRICES`, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es, and Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 516 is next.

## Choices to tell Omar (none needs his word)
- `ADMIN_SEAL_KEYS` takes the dev key only off Vercel; on Vercel only production keys. A wrong value makes the panel answer 503 and names the problem by place, never the value.
- The privacy line went into "Emails about your purchase" (the French "Your purchases" section was at 600 of its 620 characters).

## Gotchas found this leg
- None that memory does not hold now (`iptv-admin-panel-build-gotchas`, "Leg 515").
