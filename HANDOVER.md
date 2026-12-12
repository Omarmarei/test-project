# Lablo IPTV: relay leg 495 opening prompt (written 2026-12-12 by leg 494)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items are in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** 94b is one PR for the whole group, opened at the end of 94b4. Until then, commit each green part to the branch.
- The branch is pushed up to `b2703eb8` (leg 494's progress row), plus this handover's commit.
- `git -C "<wt>" status` is clean apart from gitignored paths (`artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`, `dist/`).
- Docker Desktop and `lablo-web-postgres-1` were up at 18:30.

## What leg 494 did (don't redo)
94b3 is **partial**: reissue and the code mail are done (`f0644498`). See RELAY.md under `**94b3.`, "**Done (leg 494, partial…)**" and "**Left (in order)**".
- apps/web:
  - `reissue.ts` runs in the caller's transaction (`reissueOrderCodeIn`).
  - New `apps/web/admin/code-mail.ts`, exported by the entry: reissue with counts, the replaced-code mail, and resend through `deliverCodeMail`.
  - `createMailSetup(env, { meter: false })`.
- Grants: added to `20261212120000_lablo_admin_desk` (+ reverse) and pinned in `admin-role.web.test.ts`.
- apps/admin:
  - `src/server/mail.ts` `panelMail()`.
  - The frame in `src/server/desk-writes.ts`: `run(db, …)` answers `Ran`; `inTx` wraps the 94b2 writes; specs can have `needsMail` and `refuse`; the specs `reissue` and `resend`.
  - 4 actions (25 exports).
  - The order page's three buttons, the code shown once (`DeskWrite`).
- Tests: `apps/admin/test/desk-mail.admin.test.ts` (13). 10/10 mutants killed.
- Green: lint, `pnpm typecheck`, the full `pnpm test` (572), `test:admin` (92), `test:web` (629).
- **Not run yet:** `verify:admin` (build:admin + e2e:admin) after these changes.

## Your step: finish 94b3, in this order
1. **The support-report viewer** (RELAY.md, 94b3's "The support-report viewer" line; done-when two lines below it).
   - `/report/[code]` (a new `apps/admin/src/app/report/[code]/page.tsx`, `requirePageSession()` first, like `order/[id]/page.tsx`) shows the `DiagReport` row: platform, version, date and the report's sections.
   - The read goes in `apps/web/admin/desk.ts` beside `orderDesk`.
   - The search hit: `desk.ts` ~line 118, `support-report` has `page: null`; give it a `report` page, and update `DeskHit`'s page union (line ~85-92) and the UI that links hits (`src/ui/DeskSearch.tsx`).
   - The report's shape: `packages/protocol/src/diag.ts` lines 22-84 (`diagReportSchema`: v, zoneMin, locale, telemetry, config, sources, guides, events). It is stored as `DiagReport.report` Json (`apps/web/src/server/diag.ts` `reportData`, line 61).
   - Reply templates in en/ar/fr/es that fill in the report's facts, with a copy button. Put them in a pure module (for example `src/ui/reply-templates.ts`) with unit tests in all four languages.
   - It only reads, so nothing is audited.
   - Pin the page in `test/guarded-exports.test.ts`, which names the desk's pages.
2. **e2e** (`apps/admin/e2e/walk.spec.ts`, seed in `e2e/desk-seed.ts`):
   - the report page, with the Arabic template right to left (computed `direction`);
   - the order page's reissue: preview, reason, Do it; the code is shown once (`reissue-code`); the answer comes after the step-up.
   - The panel's e2e can't read the mail outbox, so don't assert the mail there.
3. **Checks:** `pnpm verify:admin`, then lint, typecheck and the full `pnpm test`. Write the mutant list for the viewer before you run it. Tick 94b3, add a progress row, commit, push.

## Open items for Omar (carry forward)
- **A spare passkey for the admin panel.** Only "Phone" is enrolled: `/security` → step up → Add a passkey.
- **To ask at 94b4:** the optional admin env in the Vercel project `lablo-admin`:
  - mail: `LABLO_MAIL_SECRET` (it must be the site's own: it opens the sealed codes), the Resend key, `LABLO_MAIL_FROM`, `LABLO_SITE_ORIGIN`;
  - the R2 keys.
- **A choice made in leg 494, without Omar:** the panel's mails skip the site's day meter, so a few admin mails a day aren't counted towards the Resend 80/day warning.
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
- Legs are capped at 700. Leg 495 is next.

## Gotchas from leg 494
They are in memory `iptv-admin-panel-build-gotchas.md`, "Leg 494":
- a seeded BuyerMail id needs `b` + 32 hex;
- a column INSERT grant answers 23502 to `DEFAULT VALUES`;
- a test's clock moved days ahead idles the session out;
- the panel's mail in tests uses `stubEnv` + `resetPanelMail()`.
