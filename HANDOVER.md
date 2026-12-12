# Lablo IPTV: relay leg 489 opening prompt (written 2026-12-12 by leg 488)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`.
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** The 94a work (94a1-94a4) ships in 94a5's PR.
- **Commits since leg 487's handover:**
  - `fbc20936`: 1 progress row archived;
  - `7d8a518b`: 94a4 done;
  - then this handover's commit.
  - The branch is pushed up to this handover.
- `git -C "<wt>" status` is clean apart from the gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated` and `dist/`.

## What leg 488 did (don't redo)
- **94a4 is ticked.** Its record is in RELAY.md under 94a4's "Done (leg 488)" (lines 3740-3749).
  - The one wrapper: `apps/admin/src/server/guard.ts` (no Next) and `guarded.ts` (`guardedAction`, `guardedRoute`, `pageSession`, `requirePageSession`).
  - All 12 actions in `src/app/actions.ts` are `export const x = guardedAction('<policy>', '<audit name>', …)`.
  - `audit.ts`, `limits.ts`, `attempts.ts` and `security.ts`; the `/security` page with `src/ui/SecurityForm.tsx`.
  - Tests: `guard.test.ts` and `guarded-exports.test.ts` (unit), `actions.admin.test.ts` (Postgres, through the real actions). 26 mutants, all killed.
- **All green:** lint, typecheck, the full `pnpm test` (570 files), `test:admin` 51 and `build:admin` (`/`, `/login`, `/security`, `/setup`).

## Your step
**94a5: the e2e, CI's `admin` job, the runbook and the PR** (RELAY.md lines 3750-3777). Read these too:
- lines 3647-3648: the e2e must log in as `lablo_admin` and `lablo_admin_app`, which are NOLOGIN locally;
- line 3526: the PR's one production effect is the `lablo_admin` role migration on the main database, with its pre-flight, dry run and role query.

Then:
- the walk is setup → login → step-up → add a passkey → sign out, run in the built app behind the stand-in Access issuer;
- the security page's test ids are `stepup-passkey`, `stepup-code`, `add-passkey`, `sign-out`, `sign-out-everywhere`, `stepped-up` and `security-note`;
- the login ids are `login-passkey` and `login-code`.

The walk is the first time the actions run in a real Next server. Check that the forms get the wrapper's answers: the Origin must equal `LABLO_ADMIN_ORIGIN`, which is `http://localhost:<port>` off Vercel.

Then open the PR, arm it (`RELAY pr`), and end the leg as needs-you with Omar's setup list.

## Gotchas found this leg (saved in memory under "Admin panel build gotchas", leg 488)
- `AdminAudit` can't be emptied between tests, so tests read rows after a `max(id)` mark.
- Clear `AdminFailure` in every admin test's `beforeEach`.
- `next/headers`, `next/navigation` and `../src/server/live` can be mocked to test the actions whole.

## Environment
- **Before pnpm or node:** `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Postgres tests:** `LABLO_TEST_DATABASE=lablo_test_489` and `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_489` (the `lablo-web-postgres-1` container is up). **E2E:** `LABLO_E2E_PORT=5397`.
- **Scripts:** copy `C:/Users/Omarm/.claude/jobs/3b109b47/tmp/{*.sh,*.py,*.mjs,*.cjs}` to your job tmp, then `sed -i 's#jobs/3b109b47/tmp#jobs/<yours>/tmp#g'` them.
  - `gate.sh`: lint, typecheck and test, about 2 min.
  - `mutants94a4.py`: the latest mutant runner. Controls run first, and a kill counts only when the named test is among the failed lines.

## Decisions taken (don't re-argue)
- Omar's CI decisions of 2026-12-11 (RELAY.md lines 3517-3523): the watcher merges on green; only the touched e2e specs run locally; CI retries once.
- Production migrations run without asking. Production data writes, destructive DB actions and non-merge deploys still need Omar's word.

## Carry-forward reminders for Omar
- The admin panel setup (94a5's list).
- `LABLO_WEB_PRICES`.
- The lawyer brief.
- The Arabic `$US 24.99` display.
- The Samsung follow-up ticket.
- Step 42's 8 h LG soak.
- Native reviews of fr/es.
- Paymentwall's reply.
- At the first paid sale: Vercel Pro, Workers Paid and Neon Launch.
- The config expires 2027-06-07.
- No secret rotation is pending.
- Legs: cap 700; leg 489 is next.
