# Lablo IPTV: relay leg 497 opening prompt (written 2026-12-12 by leg 496)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items are in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** 94b is one PR for the whole group, opened at the end of 94b4.
- The branch is pushed up to `e8b9fc47` (leg 496's progress row), plus this handover's commit.
- `git -C "<wt>" status` is clean apart from gitignored paths (`artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`, `dist/`).
- Docker Desktop and `lablo-web-postgres-1` were up. `apps/admin/.next` holds a clean build of `e87ed3d3`.

## What leg 496 did (don't redo)
**94b4 is partial** (`e87ed3d3`). RELAY.md, under `**94b4.`, has "Done (leg 496, partial…)", "The 94b4 mutant list" (16 mutants, written before any run) and "Left after leg 496".
- apps/web:
  - `admin/compliance.ts` (exported by the entry): `eraseScope`, `eraseHouseholdIn`, `BlobDeleteFailed`, `forgetScope`, `forgetEmailIn`, `emailHeld`, `blobStoreFrom`;
  - 6 more DELETE grants in `20261212120000_lablo_admin_desk` (+ reverse) and their pairs in `admin-role.web.test.ts`.
- apps/admin:
  - `src/server/blobs.ts` (`panelBlobs`), `src/server/email-held.ts`;
  - the `erase` and `forget` specs in `desk-writes.ts`, plus the frame's `notes`, `at`, `blob-failed` and `no-blobs`;
  - 5 new actions (30 exports);
  - the household page's Erase section, `/email` (`src/ui/EmailRequest.tsx`), and a home link to it.
- Tests: `test/compliance.admin.test.ts` (8).
- CLAUDE.md: the `apps/admin` boundary row now covers mail and R2.
- Green:
  - lint (touched files) and typecheck;
  - the full `pnpm test` (the usual 4 load timeouts passed alone);
  - `test:admin` (compliance and actions) and `test:web` admin-role (21);
  - `build:admin` and the rights-names scan.
- **Not yet run:** the whole `test:admin`, and any e2e.

## Your steps (RELAY.md "Left after leg 496")
1. **e2e:** a 5th test in `apps/admin/e2e/walk.spec.ts`. It takes recovery code [4]; the walk's tests are chained.
   - `/email`: type an address, see the refusal without a step-up, then after a step-up:
     - what we hold;
     - the JSON download's contents (Playwright `page.waitForEvent('download')`);
     - forget's preview and do.
   - A household's erase: the red warnings (pin `color` with a computed style), the receipt, and no reload.
   - Seed the rows in `e2e/desk-seed.ts`. On a fresh e2e run the blob store is a memory store with no blobs, so the erase counts `blobs` by slot rows. Check what the e2e server's store holds before you assert anything about blobs.
   - No address may appear in any request's URL.
2. Run the mutant list (`artifacts/mutate94b4.py`, as `artifacts/mutate94b3r.py` does). Count a kill only after reading which check failed.
3. Run `verify:admin`, `verify:web` and the rights-names scan.
4. Tick 94b4 and 94b. Then the PR (CLAUDE.md "The PR", `--min-checks 20`). The grants migration goes to production **before** the merge (automatic): the read-only pre-flight, `prisma migrate deploy`, then a query of the grants. The live check: `joudy.lablo.net` without Access gives 403, and lablo.net's health is green.

## Watch on CI
- One local `verify:admin` run (leg 495) hung for 5 minutes on the desk test's household page (`chrome-error://`). If CI's `admin` job shows it, it's a flake item (CLAUDE.md, decision 3).
- When the desk test fails, the report test fails with it. That's a cascade, not a second bug.

## Open items for Omar (carry forward)
- **A spare passkey for the admin panel.** Only "Phone" is enrolled: `/security`, then step up, then Add a passkey.
- **To ask at the PR:** the optional admin env in the Vercel project `lablo-admin`:
  - mail: `LABLO_MAIL_SECRET` (the site's own), the Resend key, `LABLO_MAIL_FROM`, `LABLO_SITE_ORIGIN`;
  - R2: `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
  - Without them, erase answers "no-blobs", and forget and "what we hold" answer "no-mail".
- **Choices made without Omar:**
  - Leg 494: the panel's mails skip the site's day meter.
  - Leg 495: Claude wrote the ar/fr/es reply templates. They need a native review.
  - Leg 496: an erase also deletes the buyer rows of the website orders whose codes gave its licences. The orders and vouchers stay. A blob failure leaves the blobs deleted before it gone; the rows stay.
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
- Legs are capped at 700. Leg 497 is next.

## Gotchas from leg 496
They are in memory `iptv-admin-panel-build-gotchas.md`, "Leg 496":
- `BuyerReminder.stage` is only 30 or 7;
- to fail a blob delete, spy on the memory store's `delete`;
- `notes` must stay absent from the other specs' previews.
