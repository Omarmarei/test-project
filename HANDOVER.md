# Lablo IPTV: relay leg 493 opening prompt (written 2026-12-12 by leg 492)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items are in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** 94b is one PR for the whole group, opened at the end of 94b4. Until then, commit each green part to the branch.
- The branch is pushed up to leg 492's handover commit (after `50ae3b5c`, leg 492's progress row).
- `git -C "<wt>" status` is clean apart from gitignored paths (`artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`, `dist/`).
- Docker Desktop and `lablo-web-postgres-1` were up at 17:20.

## What leg 492 did (don't redo)
94b1 is done and ticked (`6f9cd131`); see RELAY.md under `**94b1.`, the "**Done (leg 492):**" list.
- Search: `apps/admin/src/ui/DeskSearch.tsx` calls `deskSearchAction` (policy `session`), which runs `deskFind` (`apps/admin/src/server/desk.ts`) on `panelMainDb()`.
- Pages: `apps/admin/src/app/{household/[id],tv/[tvIdHash],order/[id]}/page.tsx`. Shared parts are in `src/ui/DeskParts.tsx`, dates in `src/ui/format.ts`, words in `src/ui/words.ts` (`desk`, `household`, `tv`, `order`, `licence`).
- e2e: `global-setup.ts` makes, migrates and seeds `lablo_admin_e2e_main` (`e2e/desk-seed.ts`) and lets `lablo_admin` log in for the run. `walk.spec.ts` has a third test: the desk walk.
- Green: lint, typecheck, the full `pnpm test` (572 files), `build:admin`, `verify:admin`.

## Your step: 94b2, the actions' frame, the grants and the licence actions
Read first:
- RELAY.md lines 3816-3833 ("Rules for every part": main DB, audited writes, preview-and-do, the grants, audit privacy) and 3879-3888 (94b2 itself).
- The CLI functions to port, and what they open as transactions today: `apps/web/admin/licence-admin.ts` around lines 125 and 187, and `licence-cli.ts`'s checks (`upgradesLeftAlone`). They change to take a `tx` and the expected counts.
- `apps/admin/src/server/audit.ts` (`audited`, `auditEvent`).
- `apps/admin/src/app/actions.ts`, plus the tests that pin actions: `apps/admin/test/guarded-exports.test.ts` (`POLICIES`) and `apps/admin/test/actions.admin.test.ts` (it counts 13 exports and lists the session actions).
- The grants: `apps/web/test/admin-role.web.test.ts` lines 76-93. This step changes `apps/web`, so run `test:web` too.
- Write the mutant list before the run (the count check, the step-up policy, the audit order).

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
- Legs are capped at 700. Leg 493 is next.

## Gotchas from leg 492
These are in memory `iptv-admin-panel-build-gotchas.md`, "Leg 492":
- the text-alias `ORDER BY`;
- node-pg's local-zone Dates;
- the two tests a new action changes;
- the second recovery code.
