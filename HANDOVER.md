# Lablo IPTV: relay leg 529 opening prompt (written 2026-12-13 by leg 528)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **public while PR #31's CI runs** (the watcher makes it private after the merge or a failure).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `52e8d4e8` (94f1 part b, pushed). **PR #31 open and armed** (94f1, the live config; `--min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`). `git status` clean apart from gitignored `artifacts/`. Lablo-docs unchanged (`e8c4d75`).
- **Production is already migrated:** `20261214100000_config_release` applied 07:54:44 UTC and checked by query (table, 4 CHECKs, unique `issuedAt`, `lablo_admin` SELECT, 0 rows). Nothing left to run there for 94f1.

## When PR #31's notice arrives
- **Merged:** `git -C <wt> fetch origin` and merge `origin/main` into the branch (push nothing else first). Live check: `curl -s https://lablo.net/v1/config` answers `doc` and `sig` equal to `config/config.signed.json`'s byte for byte (production has no release), and `/v1/health` is ok. Add the live check to 94f1's "Done (leg 528)" line in RELAY.md (grep `Done (leg 528), commit (b)`) and a progress row; commit.
- **Failed:** read the failed job's log, fix, `node .github/scripts/secrets-scan.mjs origin/relay/iptv-20261101-214120..HEAD`, flip public (own `gh` call), push, run `RELAY pr` again with the same flags.

## Next, in order
1. **94f2. `DailyStat`, `JobRun` and the aggregates** (RELAY.md line 4397, its bullets to about 4403; review lines 3, 5, 6, 7, 13 first, at lines 4377-4396; the "Rules for every part" just above them). Build it uncommitted until PR #31 merges. Code to start from: `apps/web/src/server/daily.ts` (183 lines, `dailyJob`), the Cairo helpers in `apps/web/src/server/prices.ts`, `apps/web/prisma/schema.prisma` (Licence 256-294, WebOrder 388-419), newest migration `20261214100000_config_release`. Review line 5 adds a nullable `Licence.channel` written by the Paymentwall pingback; review line 13 changes the privacy text in en/ar/fr/es (then `build:tv` and `e2e/about.spec.ts`).
2. Then 94f3 (the home, line 4404).

## Open items for Omar (carry forward)
- Leg 527: "Samsung refunds to apply": (a) both (recommended, built until he answers), (b) only Samsung's cancellations, (c) only panel refunds still to cancel at Samsung. The VAT export's columns: his accountant (a note, nothing to decide).
- Leg 525: Paymentwall's optional `PAID_AMOUNT`/`PAID_CURRENCY` pingback parameters; counsel on "What a purchase cost".
- Prices go in the panel (`/prices`); the sale on lablo.net opens with the book's first live `web` row.
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b); the redeem-by day: (a) built.
- Set `ADMIN_SEAL_KEYS` on the panel's Vercel project; counsel on "Every code we make is also kept encrypted".
- Earlier, unchanged: 94g (3-4 legs), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 529 is next.

## Gotchas (not in memory)
- 94g's split and review should be its own leg's whole first half (leg 527: splitting a group and starting its first part filled one leg).
- Leg 528's helpers to copy: `artifacts/528/prod-94f1.cjs` (pre-flight check|dry|after for one new table), `artifacts/528/mutate94f1.py` (multi-edit mutants, an `only` filter, an e2e mode that rebuilds `build:web` per mutant then a clean rebuild and control).
