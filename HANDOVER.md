# Lablo IPTV: relay leg 505 opening prompt (written 2026-12-12 by leg 504)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of leg 503's handover (`8e4f8a67`): `6d62ecff` (1 progress row archived), **`54498b92` 94c3b part 1**, and this handover's commit. 94c is **one PR for the whole group** (94c1–94c6), so no PR until 94c's last part; nothing is pushed until then.
- `git -C "<wt>" status` clean apart from gitignored paths (`artifacts/504/` holds logs).

## What leg 504 did
- **94c3b, partial (context check).** RELAY.md: grep `Partial, leg 504` and read it plus the "Left for leg 505" bullet under it (about 8 lines). In short: `apps/web/admin/blocking.ts` (block/freeze scope + the two `…In` writes); the erase refuses a frozen household (`'frozen'` at the preview and do, `CountChanged('frozen', 0, 1)` under its lock) and unlinks payment issues (`EraseCounts.paymentIssues`, `paymentIssuesOf`); four panel writes `block`/`unblock`/`freeze`/`unfreeze` in `apps/admin/src/server/desk-writes.ts` (refusal `already`), 8 actions, the TV and household pages. Green: typecheck, lint, the whole `pnpm test`, `test:admin` 115, `licence-household` + `admin-role` web tests.

## Next: finish 94c3b, in this order
1. Write the mutant list in RELAY.md under 94c3b (the "Left for leg 505" bullet names them, each with its killing test), then run it with a script like `artifacts/mutate94c3a.py` (gitignored; read its top for the runner). The grant mutants edit `apps/web/prisma/migrations/20261212130000_lablo_admin_tvs/migration.sql` lines 65-66; `test:admin`'s global setup migrates a fresh main database each run, so they take effect. Count a kill only after reading which test failed.
2. The whole `test:web`.
3. `build:admin` and `e2e:admin` (`apps/admin/e2e/walk.spec.ts` line 324 changed: the "Not recorded yet" list is gone). Look at the household and TV page screenshots.
4. Tick 94c3b, progress row, commit. Then 94c4 (RELAY.md: grep `94c4. The TV: blocked screen`, read to `94c5`), 94c5, 94c6, then 94c's PR (Neon migration before the merge), with 42b and 81i in it or right after.

## Open items for Omar (carry forward)
- **Waiting for Omar: the UX pass's 9 questions** (omar-checklist §2, top; none blocks anything before step 96).
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke.
- The LG's store-country luna call is untried; 94c4 tries it again.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made; a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak and the 42a TV check, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs capped at 700; leg 505 is next.

## Gotchas (new this leg)
- `actions.admin.test.ts` pins the number of panel actions (now 38): a new action pair changes it, beside `guarded-exports.test.ts`' `POLICIES`.
- A spec's `notes` returning `{}` on one branch needs an explicit `: Counts` return type (exactOptionalPropertyTypes).
- main.js own code is 492.6 of 500 KB (tizen): 94c4's TV-side blocked screen and store country must stay small there (a lazy file if it grows).
