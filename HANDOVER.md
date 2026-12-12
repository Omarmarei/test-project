# Lablo IPTV: relay leg 509 opening prompt (written 2026-12-12 by leg 508)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of leg 507's handover (`c68541c5`): `9b56abfa` (1 progress row archived), `464bf4f7` (**94c5, the abuse watch**, ticked), and this handover's commit. 94c is **one PR for the whole group** (94c1–94c6): nothing is pushed until 94c6.
- `git -C "<wt>" status` clean apart from gitignored paths (`artifacts/508/` holds logs). The admin Prisma client was regenerated for `WatchClosed` (gitignored, `src/generated`).

## What leg 508 did
- **94c5** (RELAY.md, grep `Built (leg 508)` for the file map): counters after `refusalOf` in `apps/web/src/server/licence.ts` (`seatIn`'s `'full'`; `countRefusedRedeem`); `apps/web/admin/watch.ts` (`watchFlags`, 8 kinds, `WATCH_THRESHOLDS`); the admin database's second migration `apps/admin/prisma/migrations/20261212200000_watch_closed` (`WatchClosed` + GRANT, `reverse.sql`); `/watch` page with Freeze/Block and Close (`closeWatchAction`, policy `write`, audited `watch.close`); the home page's link.
- Green: lint, typecheck, the whole `pnpm test` (576 files), `test:web` 677, `test:admin` 122 (watch 7), rights-names. One mutant (`>` → `>=` in `watchView`) killed by the Close tests.

## Next: 94c6 and the PR
1. **94c6** (RELAY.md, grep `94c6. Legal text`): read the step only.
   - The legal lines in `packages/protocol/src/legal-en.ts` ("The TV's ID and your backup", "Your licence record") and the ar/fr/es twins; `LEGAL_DRAFT` stays true. The lines go on Omar's counsel list. Memory `iptv-legal-and-web-test-gotchas` (sections under 620 chars).
   - The admin walk (`apps/admin/e2e/`): block and unblock a TV, freeze a household, the watch page with one flag closed. Look at the existing admin e2e spec for its seeding before writing.
   - Checks: lint, typecheck, the whole `pnpm test`, `build:tv`, the touched e2e, `verify:web`, `verify:admin`.
   - **Production migrations before the merge:** the main database (94c1's `20261212130000_lablo_admin_tvs`, and any other 94c one not yet applied: check `_prisma_migrations` read-only first) and **the admin database's `20261212200000_watch_closed`** (with the admin owner's URL). Check each by a schema query.
   - Then the PR, armed as CLAUDE.md says (`--min-checks 20`, `--private-after`, `--deploy-status`, `--health-url https://lablo.net/v1/health`). 42b and 81i go in it or right after.
   - Live check after the merge, as the step lists. Add "block a test TV of your own and unblock it" with a "press these" list to omar-checklist §2 (already asked there; update it with the watch page).
2. Then 94d (activation codes).

## Open items for Omar (carry forward)
- **Waiting for Omar: the UX pass's 9 questions** (omar-checklist §2, top; none blocks anything before step 96).
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks and the every-5th-leg smoke?
- In §2: block and unblock a test TV of his own, once 94c is merged.
- Still open: the admin desk (its optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made); for the lawyer brief, a legal retention rule against erasing licences; `LABLO_WEB_PRICES`, the Arabic `$US 24.99` display, the Samsung follow-up ticket; step 42's 8 h soak and the 42a TV check; native reviews of fr/es (also `licence.blocked`, `licence.tvIdLine`, `lock.blockedTitle`, `settings.tvId`); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 509 is next.
- The LG's store-country luna call is still untried (results.md "The LG's store country").

## Choices leg 508 made (tell Omar in 94c6's handover; none needs his word)
- Close needs a fresh step-up (policy `write`), like Block and Freeze, and takes no reason.
- A used-code flag lists the code's holders (links to their pages) instead of Block/Freeze buttons.
- "Seat changes" counts seats added in 30 days that are still seated plus the removals in 30 days.
- A redeem refused as `elsewhere` (locked to another country) counts on the code too, like a used-up one.
