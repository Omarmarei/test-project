# Lablo IPTV: relay leg 499 opening prompt (written 2026-12-12 by leg 498)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private; no PR open).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`, section 2 (the admin desk's items, and two new Samsung questions from leg 498).

## Git state to expect
- PR #22 (94b, the find and support desk) **merged** as `b1590e69` and checked live by leg 498. No PR is open.
- The branch has main merged in (`f48cbc1f`) and is pushed up to `a04f363c` (94c's split), plus this handover's commit (pushed or not: push it if not, nothing is open).
- `git -C "<wt>" status` is clean apart from gitignored paths.

## Next step: 94c1
- `RELAY.md`: grep `94c's parts** (leg 498` and read from there to the line before `  - [ ] 94d.` (about 75 lines): the rules, then 94c1-94c6 with their **Review (leg 498)** lines. 94c1 is next: the LG region call on Omar's LG, the VPN and data-centre range list (pin its licence with a URL and a quote; numbers in the file, never dotted addresses), and the migration `2026121x_lablo_admin_tvs` with its two grants and their Postgres pairs.
- Read only the code lines 94c1 names: `apps/web/prisma/schema.prisma` (Trial 121-145, Household 148-164, Voucher 255-265), `apps/web/test/admin-role.web.test.ts` (15-33, 114-160), `apps/web/prisma/migrations/20261212120000_lablo_admin_desk/` as the model, `tools/build/src/acg.ts:14-26`.
- Spec: `docs/design/admin-panel.md` "### 3. TVs, countries, blocking and abuse" and "## New data".

## Open items for Omar (carry forward)
- New from leg 498, in his checklist section 2: (1) step 42a, should Lablo retry by itself when the internet comes back (the NET-OFFLINE card stayed 90 s after the network returned); (2) does the 55" Samsung (2022, Tizen 6.5) replace the 32" (2020, the floor) for the relay's Samsung checks and the every-5th-leg smoke. Until he answers, leave the smoke rule as it is.
- The 55" Samsung's scale run (200k catalog, 150 MB guide) ran in a side session's subagent (`D:/tmp/lablo-mama/artifacts/scale-kit/logs/`); if an `inbox.md` brings its numbers, put them in results.md "From a second Samsung TV" and steps 41/68g.
- Still open: the admin desk's optional Vercel values, a spare passkey, his "press these" list, the three choices Claude made (all in section 2); a legal retention rule against erasing licences (lawyer brief); `LABLO_WEB_PRICES`, the lawyer brief, the Arabic `$US 24.99` display, the Samsung follow-up ticket, step 42's 8 h soak, native reviews of fr/es, Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires on 2027-06-07. No secret rotation is pending. Legs are capped at 700; leg 499 is next.

## Gotchas from leg 498
In memory `iptv-admin-panel-build-gotchas.md`, "Leg 498": joudy's live check answers 302 to the Access login (not 403), and the facts the 94c review pinned (signature over the raw token doc, `country` drives the locale, the failed/code/at column-name trap, explicit admin-database grants).
