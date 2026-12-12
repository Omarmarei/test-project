# Lablo IPTV: relay leg 488 opening prompt (written 2026-12-12 by leg 487)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`.
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** The 94a work (94a1-94a4) ships in 94a5's PR.
- **Commits since leg 486's handover:**
  - `1288b056`: 4 progress rows archived;
  - `e18ab1d6`: 94a3 done;
  - then this handover's commit.
  - The branch is pushed up to this handover.
- `git -C "<wt>" status` is clean apart from the gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated` and `dist/`.

## What leg 487 did (don't redo)
- **94a3 is ticked.** Its record is in RELAY.md under 94a3's "Done (leg 487)".
  - `apps/admin/src/server/sign-in.ts`: the actions' logic, kept free of Next.
  - `src/server/live.ts`: `liveDeps` and `panelDeps`, with the alerts wired to `adminAlert`.
  - `src/server/qr.ts`: the QR code, drawn with `uqr`.
  - `src/app/actions.ts`: the server actions.
  - The pages `/`, `/login` and `/setup`.
  - `src/ui/SetupForm.tsx` and `LoginForm.tsx`.
  - Tests: `sign-in.admin.test.ts`, `live.test.ts` and `qr.test.ts`; 13 mutants, all killed.
- **All green:** lint, typecheck, the full `pnpm test` (568 files), `test:admin` 41 and `build:admin`.

## Your steps, in order
1. **94a4: sessions, step-up, audit and the hardening** (RELAY.md lines 3727-3739). Its first bullet is new: the "From 94a3" line, which puts the actions and the pages' `signedIn` behind the one wrapper and adds a factors page. Read these first:
   - `apps/admin/src/app/actions.ts`;
   - `src/server/sign-in.ts` and `src/server/session.ts`;
   - `factors.ts` lines 66-125 (sessions and the code lock);
   - `prisma/schema.prisma` lines 99-140 (`AdminAudit`, `AdminFailure`, `AdminLock`; the tables exist already, so check them before planning a migration);
   - `src/ui/LoginForm.tsx` for the forms' pattern.
2. **94a5** (line 3740): the e2e with the Access stand-in and the virtual authenticator, CI's `admin` job, the runbook, and the PR. Then needs-you for Omar's setup list.

## Gotchas found this leg (not in memory)
- Server actions return their answers to the browser. Keep the session token in `setCookie` only, and pin that in a test (`Object.keys(done)`), as `sign-in.admin.test.ts` does.
- `ffmpeg-debs` and `media-image` still run `apt-get update` against `packages.microsoft.com`. If either fails with a 403, give it 95g's fix: drop the Microsoft apt source.

## Environment
- **Before pnpm or node:** `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- **Postgres tests:** `LABLO_TEST_DATABASE=lablo_test_488` and `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_488` (the `lablo-web-postgres-1` container is up). **E2E:** `LABLO_E2E_PORT=5396`.
- **Scripts:** copy `C:/Users/Omarm/.claude/jobs/142892a3/tmp/{*.sh,*.py,*.mjs,*.cjs}` to your job tmp, then `sed -i 's#jobs/142892a3/tmp#jobs/<yours>/tmp#g'` them.
  - `gate.sh`: lint, typecheck and test, about 2 min.
  - `mutants94a3b.py`: the latest mutant runner. Controls run first, and a kill counts only when the named test is among the failed lines.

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
- Legs: cap 700; leg 488 is next.
