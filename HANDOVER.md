# Lablo IPTV: relay leg 510 opening prompt (written 2026-12-13 by leg 509)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`, **private** (no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2.

## Git state to expect
- No PR open. On top of leg 508's handover (`729e210d`): `91b3a355` (1 progress row archived), `d281f560` (**94c6 part 1**: the legal text + the daily country sweep), `4200103b` (94c6's partial note), and this handover's commit. 94c is **one PR for the whole group**: nothing is pushed yet.
- **Uncommitted on purpose, not yet run:** `apps/admin/e2e/desk-seed.ts` (`seedWatch`), `apps/admin/e2e/walk.spec.ts` (the 6th test, 94c6's walk), `e2e/backup-api.spec.ts` (fix for an e2e:web failure from 94c4). Anything else in `git status` (beyond gitignored `artifacts/509/`, `artifacts/509-tools/`) is not this leg's.

## Next: finish 94c6 (RELAY.md, grep `Partial (leg 509)`: read those lines only)
1. `pnpm --dir <wt> build:web`, then `pnpm --dir <wt> exec playwright test -c playwright.web.config.ts e2e/backup-api.spec.ts apps/web/e2e/legal.spec.ts` (logs to `artifacts/510/`). The backup-api fix: `checkLicence()` answers `tvId` since 94c4, pinned as `tvIdLabel(tokenHash(licence.tvId)!)`. Green → commit it.
2. `pnpm --dir <wt> verify:admin` (needs the `lablo-web-postgres-1` container, which was up). The new walk test (`walk.spec.ts`, last test): recovery[4], TOTP step-up, Block → Unblock on `/tv/<WATCH_TV>`, Freeze on `/household/<WATCH_HOUSEHOLD>`, `/watch` with the tv-countries flag closed, the audit rows. A desk write calls `router.refresh()`, which swaps Block for Unblock, so the helper waits for the opposite form instead of the status line. Debug it if red; then commit seed + spec. Look at its screenshots (15/16/17).
3. **Production migrations** (no word needed: CLAUDE.md DoD item 3): `pnpm --filter @lablo/web exec prisma migrate deploy` with `DATABASE_URL` set to production.env's `DATABASE_URL_DIRECT`, and the admin one (`@lablo/admin`, `ADMIN_MIGRATE_URL`); load the values without printing them (see how leg 497/489 ran it: RELAY.md grep `applied** with`). Then `node <wt>/artifacts/509-tools/prod-94c.cjs "D:/My Secrets/Lablo/production.env" <wt> main after` and `… admin after`: want 12 new columns, `TvCountry` + `PaymentIssue`, 3 CHECKs, `lablo_admin`'s 4 new column grants; admin: `WatchClosed` with SELECT/INSERT/UPDATE for `lablo_admin_app`. The dry runs at leg 509 were clean.
4. The PR: secrets scan, flip public (own call), `gh pr create` with `artifacts/509/pr-body.md` (title like `feat(admin): TVs, countries, blocking and the abuse watch (step 94c)`), then `RELAY pr --run iptv-20261101-214120 --number <N> --feature "94c: TVs, countries, blocking, abuse watch" --min-checks 20 --private-after --deploy-status --health-url https://lablo.net/v1/health`.
5. On the merge notice: the live check as 94c6 lists (panel 403 without Access; health 200; a read-only query shows `Trial.lastCheckAt` written after the deploy; never send a made-up check). Tick 94c6 and 94c, log it.
6. Then 42b and 81i (their own PR, after 94c's merge), then 94d.

## Open items for Omar (carry forward)
- Waiting for Omar: the UX pass's 9 questions (omar-checklist §2, top; none blocks anything before step 96).
- In §2: block and unblock a test TV of his own once 94c is merged (item 6 now covers the abuse watch; Lablo-docs `cbe9ecf`), and the counsel line for 94c6's legal text.
- Still asked in §2: does the 55" Samsung replace the 32" for the relay's Samsung checks?
- Still open: the admin desk's optional Vercel values, a spare passkey; a legal retention rule against erasing licences; `LABLO_WEB_PRICES`, the Arabic `$US 24.99`, the Samsung follow-up ticket; step 42's 8 h soak and the 42a TV check; native reviews of fr/es (now also the new legal lines); Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation pending. Legs are capped at 700; leg 510 is next.

## Choices to tell Omar in 94c6's handover (none needs his word)
- Leg 508's: Close needs a fresh step-up and takes no reason; a used-code flag lists the code's holders; "Seat changes" = seats added in 30 days still seated + removals in 30 days; a redeem refused as `elsewhere` counts on the code.
- Leg 509's: the privacy text promises countries are kept 365 days after the last check from each, so the daily job now also deletes a quiet TV's old countries (`sweepTvCountries`); the latest check's own fields (country, store country, VPN date, app version) stay with the TV's record. The TV ID line says it is "the start of the hash" (it is 45 bits of `tvIdHash`, `tvIdLabel`).

## Gotchas found this leg (not yet in memory beyond what is noted)
- A Bash `cd` into Lablo-docs makes it the session's shared checkout and Edit is refused there (memory `bg-cd-moves-guard`).
- `legal.test.ts` pins privacy section indexes by number (sections 10–15): a new section shifts them; French and Spanish hit the 620-character section limit first.
