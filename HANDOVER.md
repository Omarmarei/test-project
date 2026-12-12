# Lablo IPTV: relay leg 496 opening prompt (written 2026-12-12 by leg 495)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items are in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** 94b is one PR for the whole group, opened at the end of 94b4.
- The branch is pushed up to `eb7249f1` (leg 495's progress row), plus this handover's commit.
- `git -C "<wt>" status` is clean apart from gitignored paths (`artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`, `dist/`).
- Docker Desktop and `lablo-web-postgres-1` were up at 18:50. `apps/admin/.next` holds a clean build of `a7498ced`.

## What leg 495 did (don't redo)
**94b3 is done** (`a7498ced`; RELAY.md under `**94b3.`, "Done (leg 495…)").
- `apps/web/admin/desk.ts`: `reportDesk` / `DeskReport`; the support hit's `page: 'report'`.
- apps/admin:
  - `src/app/report/[code]/page.tsx`;
  - `src/ui/reply-templates.ts` (en/ar/fr/es);
  - `src/ui/CopyText.tsx`;
  - `DESK_SUPPORT_CODE` in `src/server/desk.ts`;
  - WORDS `report`.
- Tests:
  - `test/reply-templates.test.ts` (17);
  - `desk.admin.test.ts` (+2);
  - `walk.spec.ts`'s 4th test: the report page, and a reissue refused without a step-up, then the code shown once.
- Mutants: 19/19 killed (`artifacts/mutate94b3r.py`).
- Green: lint, typecheck, the full `pnpm test`, `test:admin` (94), `e2e:admin` 4/4.

## Your step: 94b4 (RELAY.md lines 3918-3937)
Do the work in this order:
1. Erase a household. Read `sync.ts:160` `lockHousehold`, and spec `docs/design/admin-panel.md` "### 10. Compliance" (line 234).
2. Forget an email: `forgetBuyerEmail` plus the `Subscriber` row.
3. "What do you hold about this email": a page and a JSON download, behind a step-up, audited with the keyed hash.
4. **Write the 94b mutant list first.** Then the done-when checks: `verify:admin` and `verify:web`, and the final grants test.
5. Open the PR (CLAUDE.md "The PR", `--min-checks 20`). The grants migration `20261212120000_lablo_admin_desk` goes to production **before** the merge (automatic, no word needed).

Patterns to follow:
- The frame for the writes: `apps/admin/src/server/desk-writes.ts`. Each spec has `keys`, `parse`, `resolve`, `refuse`, `auditTarget`, `count` and `run`. `run(db, …)` answers `Ran`.
- Each new action goes in `test/guarded-exports.test.ts` `POLICIES`. Each new page goes in that file's page list.
- A new grant goes in the migration, its reverse, and `admin-role.web.test.ts` (pairs).

## Watch on CI
One local `verify:admin` run hung for 5 minutes on the desk test's household page (`chrome-error://`). That page is untouched by 94b3. The next runs passed in 38 s.
- If CI's `admin` job shows it, it's a flake item (CLAUDE.md, decision 3).
- When the desk test fails, the report test fails with it (`recovery` is empty). That's a cascade, not a second bug.

## Open items for Omar (carry forward)
- **A spare passkey for the admin panel.** Only "Phone" is enrolled: `/security`, then step up, then Add a passkey.
- **To ask at 94b4:** the optional admin env in the Vercel project `lablo-admin`:
  - mail: `LABLO_MAIL_SECRET` (it must be the site's own), the Resend key, `LABLO_MAIL_FROM`, `LABLO_SITE_ORIGIN`;
  - the R2 keys.
- **Choices made without Omar:**
  - Leg 494: the panel's mails skip the site's day meter.
  - Leg 495: the reply templates were written by Claude in ar/fr/es. Add them to the native-review list.
- **Not checked by the review:** a legal retention rule against erasing a household's licences. It can go in the lawyer brief.
- **Other open items:**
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
- Legs are capped at 700. Leg 496 is next.

## Gotchas from leg 495
They are in memory `iptv-admin-panel-build-gotchas.md`, "Leg 495":
- the Windows clipboard gives back CRLF;
- the walk's tests are chained, so an e2e mutant runs the whole `walk.spec.ts`;
- recovery codes [0], [1] and [2] are used; a 4th test takes [3].
