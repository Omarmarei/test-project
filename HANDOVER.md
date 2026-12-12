# Lablo IPTV: relay leg 492 opening prompt (written 2026-12-12 by leg 491)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items are in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** The branch is pushed up to this handover's commit (`595062ec` is leg 491's progress row).
- `git -C "<wt>" status` is clean apart from gitignored paths (`artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`, `dist/`).
- Docker Desktop and `lablo-web-postgres-1` were up at 17:40.

## What leg 491 did (don't redo)
94b1's server half is done (`83aa469c`); see RELAY.md under `**94b1.`, the "**Done (leg 491" list.
- `test:admin` also makes `lablo_admin_test_main` from apps/web's migrations. It reads that database as `lablo_admin` through the owner's login with `options=-c role=lablo_admin` (`asRole`, `webPrisma`, `MAIN_TEST_DATABASE` in `apps/admin/test/admin-db.ts`). Nothing flips LOGIN.
- `apps/web/admin/main-db.ts`: `mainDb(url)` and `createMainDb(url)`.
- `apps/web/admin/desk.ts`, exported by `@lablo/web/admin`:
  - `sortDeskQuery`, `deskSearch` (plain `DeskHit`s);
  - `householdDesk`, `tvDesk`, `orderDesk`.
- `codeCover` now also answers `ones` (licence id → TV).
- Tests: `apps/web/test/desk.test.ts` (10) and `apps/admin/test/desk.admin.test.ts` (12, whose seed is a good model for the e2e's seed).

## Your step: finish 94b1 (the UI half)
Read RELAY.md's "**Left, in order:**" list under `**94b1.` (grep `Done (leg 491`, about 15 lines). Its five items, in order:
1. Add the `@lablo/crypto` and `@lablo/protocol` dependencies to apps/admin, then `pnpm install`.
2. The search box.
3. The three pages.
4. The e2e and its seed.
5. The done-when checks.

Read first:
- `apps/web/admin/desk.ts`'s types (lines 24-90: `DeskQuery`, `DeskSorted`, `DeskHit`; then `DeskHousehold`, `DeskTvAlone`, `DeskOrder` further down).
- The neighbours to copy:
  - `apps/admin/src/server/guarded.ts` (`requirePageSession`, `guardedAction`);
  - `apps/admin/src/app/security/page.tsx`;
  - `apps/admin/src/ui/SecurityForm.tsx`;
  - `apps/admin/src/ui/words.ts`;
  - `apps/admin/test/guarded-exports.test.ts`.
- For the e2e: `apps/admin/e2e/global-setup.ts` (41 lines) and `apps/admin/e2e/admin-e2e.ts` `panelEnv()` (`DATABASE_URL` points at `lablo` today; point it at a migrated e2e main database).

94b is one PR for the whole group, opened at the end of 94b4. Until then, commit each green part to the branch.

## Open items for Omar (carry forward)
- **A spare passkey for the admin panel.** Only "Phone" is enrolled: `/security` → step up → Add a passkey.
- **New with 94b (ask at 94b4):** the optional admin env in the Vercel project `lablo-admin`:
  - mail: `LABLO_MAIL_SECRET`, the Resend key, `LABLO_MAIL_FROM`, `LABLO_SITE_ORIGIN`;
  - the R2 keys.
- **Not checked by the review:** a legal retention rule against erasing a household's licences. It can go in the lawyer brief.
- Other open items:
  - `LABLO_WEB_PRICES`;
  - the lawyer brief;
  - the Arabic `$US 24.99` display;
  - the Samsung follow-up ticket;
  - step 42's 8 h LG soak;
  - native reviews of fr/es;
  - Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid, Neon Launch.
- The config expires on 2027-06-07.
- No secret rotation is pending.
- Legs are capped at 700. Leg 492 is next.

## Gotchas from leg 491 not yet elsewhere
- A `DeskHit` crosses a server action, so it holds no bigint and gives its dates as ISO text. The page data (`DeskHousehold` and the others) still holds `bigint` ids and `Date`s, so render it in server components only.
