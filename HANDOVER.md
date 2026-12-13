# Lablo IPTV: relay leg 528 opening prompt (written 2026-12-13 by leg 527)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `4364a01c` (94f1 part a, NOT pushed: push it with the PR). `c72b1a55` (94f's review) is pushed. main is `6c0ab5a1`. `git status` clean apart from gitignored `artifacts/`. Lablo-docs at `e8c4d75` (pushed).
- The dev Prisma client was regenerated for `ConfigRelease`; the local web test database has the new migration (the web tests migrate it).

## Next, in order
1. **Finish 94f1** (RELAY.md: grep `94f1. \`ConfigRelease\``; read that bullet, its "Partial (leg 527)" and "Left, in order" lines, and 94f's review lines 0-14 just above it, about lines 4375-4396). Left: (1) the e2e on the third web server (`lablo_e2e_book`, port 3103: `apps/web/e2e/global-setup.ts`, `playwright.web.config.ts`, a new `apps/web/e2e/live-config.spec.ts` listed in `.github/scripts/e2e-parts.mjs`; seed with `apps/web/test/config-release.ts`'s `releaseRow`); (2) web.md "The live config"; (3) the mutation list, written first, then the run; (4) `test:web` whole, `build:web`, the touched web e2e specs; (5) the production pre-flight, dry run and `prisma migrate deploy` of `20261214100000_config_release` BEFORE the merge, a schema query, then PR A and the live check (`https://lablo.net/v1/config` still serves the bundled doc byte for byte).
2. Then 94f2 (`DailyStat`, `JobRun`, the aggregates), its review lines 3, 5, 6, 7, 13 first.

## Code to read for 94f1's rest
- `apps/web/src/server/live-config.ts` (whole, ~200 lines), `apps/web/test/config-release.ts`, `apps/web/test/live-config.web.test.ts` (the route-level pattern: `vi.useFakeTimers({ toFake: ['Date'] })`).
- `apps/web/src/server/licence.ts:1279-1300` (`licenceDeps` async, `licenceRoute` awaits `deps()`).

## Open items for Omar (carry forward)
- New (leg 527): "Samsung refunds to apply": (a) both (recommended, built until he answers), (b) only Samsung's cancellations, (c) only panel refunds still to cancel at Samsung. The VAT export's columns: his accountant (a note, nothing to decide).
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b); the redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged: 94g (3-4 legs), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 528 is next.

## Gotchas from this leg (not yet in memory)
- Splitting and reviewing a group plus starting its first part filled one leg (the context check came 30 minutes into 94f1's code): the next group's split (94g) should be its own leg's whole first half.
