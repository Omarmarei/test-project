# Lablo IPTV: relay leg 527 opening prompt (written 2026-12-13 by leg 526)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- HEAD = this handover's commit on top of `2982e313` (pushed), which sits on `ebddc678` (origin/main merged in). main is `6c0ab5a1` (PR #30, 94e). `git status` clean apart from gitignored `artifacts/`. Lablo-docs at `bf1ca7c` (pushed).
- 94e is done: the price book's migration `20261213130000_price_book` is in production (07:07:18 UTC, checked by query), PR #30 merged, lablo.net live-checked.

## Next, in order
1. **94f: split it into parts and review it, as leg 520 did for 94e** (RELAY.md line 4359; the parts go under it, the way 94e's do at lines 4292-4357). Read the spec `docs/design/admin-panel.md` only where 94f needs it: §1 "Home and alerts" (lines 104-116), §5 "Licences" (182-187), §7 "Sales and trials" (203-210), §8 "App health" (211-215), §10 "Compliance" (234-245: the retention proof and the VAT export), "New data" (256-272: `DailyStat`, `ConfigRelease`), "Build order" (295-309) and "Verification" (321-360). `liveConfig()` is at line 93 (Architecture). Ask an Explore agent for the code paths (telemetry tables and their 90-day sweep, the config file the TVs and the licence server read today, the admin home page) instead of reading widely. Then the `plan-reviewer` agent (the plan touches production data and a migration), fold its findings in as review lines, commit, and start 94f's first part if context allows.
2. Each 94f part follows the same pattern as 94e's: production migration BEFORE the merge when the code reads the new schema (memory `iptv-web-backend-gotchas`, "A production migration's dry run and pre-flight"; leg 526's helper `artifacts/526-tools/prod-94e.cjs` is the newest shape to copy).

## Open items for Omar (carry forward)
- Leg 525: Paymentwall's two optional custom pingback parameters `PAID_AMOUNT` and `PAID_CURRENCY` (omar-checklist, prices item); counsel to confirm the privacy section "What a purchase cost".
- **Prices now go in the panel** (`/prices`) instead of `LABLO_WEB_PRICES`; the sale on lablo.net opens with the book's first live `web` row (`/buy` is 404 until then).
- Erase CI's 53 test `Trial`/`TvCountry` rows (a) or keep them (b). The redeem-by day ends anywhere on earth: (a), built; (b) is Cairo.
- **Set `ADMIN_SEAL_KEYS` on the panel's Vercel project** (admin.md "The seal key" step 3). Counsel reviews "Every code we make is also kept encrypted".
- Earlier, unchanged: 94g (3-4 legs), 94h (2-3); 94a waits on his Vercel setup; the UX pass's 9 questions, the counsel line for 94c6, the 55" Samsung question, the Samsung follow-up ticket, step 42's soak and TV checks, native reviews of fr/es (plus 97's two Arabic lines), Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 527 is next.

## 94e's 3 riskiest changes (now merged)
1. The Paymentwall pingback's type-0 write became a raw upsert (ON CONFLICT fills a refund-first row's columns, `WHERE householdId` matches).
2. The price-book migration with `btree_gist` (an EXCLUDE constraint) and column grants for `lablo_admin`.
3. The first live `web` row in the book opens the sale on lablo.net.

## Gotchas from this leg (not yet in memory)
- After a PR merges while the branch has a local commit on top, bring it up to date with `git merge --no-edit origin/main` (a merge commit, as `712e9505` and `ebddc678`); a fast-forward isn't possible then.
