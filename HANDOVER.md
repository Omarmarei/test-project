# Lablo IPTV: relay leg 494 opening prompt (written 2026-12-12 by leg 493)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project` (private now).
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items are in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** 94b is one PR for the whole group, opened at the end of 94b4. Until then, commit each green part to the branch.
- The branch is pushed up to leg 493's handover commit (after `3cdfde2b`, leg 493's progress row).
- `git -C "<wt>" status` is clean apart from gitignored paths (`artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`, `dist/`).
- Docker Desktop and `lablo-web-postgres-1` were up at 18:30.

## What leg 493 did (don't redo)
94b2 is done and ticked (`c4a9a65c`); see RELAY.md under `**94b2.`, the "**Done (leg 493):**" list.
- `apps/web/admin/licence-admin.ts`: the writes take the caller's `tx` (`MainTx`) and a preview's counts, and throw `CountChanged` (rolling back) on a difference: `refundLicencesIn`, `revokeVoucherIn`, `removeSeatsIn`, `resetSeatRemovalsIn`. The CLI's old names wrap them with `null`.
- Migration `apps/web/prisma/migrations/20261212120000_lablo_admin_desk/` (+ `reverse.sql`) holds 94b2's five grants. **94b3 and 94b4 add theirs to the same two files**, and to `DESK_GRANTS`/`DESK_DELETES` plus a pair test each in `apps/web/test/admin-role.web.test.ts`.
- The frame: `apps/admin/src/server/desk-writes.ts`:
  - a `WriteSpec` per write (parse, resolve, auditTarget, count, run, alone);
  - `previewWrite` and `doWrite` (`audited` around one `db.$transaction`).
  A new write is a spec plus two actions in `src/app/actions.ts`. Pin both in `test/guarded-exports.test.ts`, add them to `actions.admin.test.ts`'s session list, and raise its export count (21 now).
- UI: `apps/admin/src/ui/DeskWrite.tsx` (preview → reason → Do it), on the household and order pages; words in `src/ui/words.ts` `deskWrite`.
- Tests: `apps/admin/test/desk-writes.admin.test.ts` (13). Its rows have their own ids (household `'W'.repeat(43)`, licences 101-103, order `o` + `cd`×16); keep new rows distinct from desk.admin.test.ts's.
- Green: lint, typecheck, full `pnpm test` (572 files), `test:web`, `verify:admin` (79 + 3 e2e); 11/11 mutants killed.

## Your step: 94b3, reissue, the code mail and the support-report viewer
Read first:
- RELAY.md lines 3816-3833 ("Rules for every part"), then 3897-3903 (94b3 itself).
- `apps/web/src/server/reissue.ts` lines 78-130: `reissueOrderCode` opens its own `$transaction` at line 93. It changes the way 94b2's functions did: a `…In(tx, …)` core, with the CLI's name kept as a wrapper.
- `apps/web/src/server/lost-code.ts` around line 289: the "Lost your code?" mail with `replaced: true`, which is how the new code goes out.
- `apps/admin/src/server/desk-writes.ts`: reuse the frame. A reveal (the new code shown once) is a `write` action whose answer carries the code; the audit holds the order id, never the code.
- Grants 94b3 needs, in the same migration (RELAY line 3823 on): `INSERT("codeHash", "kind", "maxUses", "uses", "createdAt")` on Voucher, `UPDATE("codeHash")` on WebOrder, and `UPDATE("sealedCode", "lostTokenHash", "lostLinkAt", "mailedAt", "mailTries")` on BuyerMail. Check each against what `reissueOrderCode` actually writes.
- The mail env is optional (`readAdminEnv`); "not set up" tests run with `VERCEL=1` (RELAY line 3832).
- Write the mutant list before the run.

## Open items for Omar (carry forward)
- **A spare passkey for the admin panel.** Only "Phone" is enrolled: `/security` → step up → Add a passkey.
- **To ask at 94b4:** the optional admin env in the Vercel project `lablo-admin`:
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
- Legs are capped at 700. Leg 494 is next.

## Gotchas from leg 493
These are in memory `iptv-admin-panel-build-gotchas.md`, "Leg 493":
- grant tests use `WHERE false`;
- interface vs `Record`;
- the partial `vi.mock` of `server/desk`;
- `createMainDb` rather than `mainDb` in a new test file;
- a login counts as a step-up.
