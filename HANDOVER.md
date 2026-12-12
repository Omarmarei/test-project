# Lablo IPTV: relay leg 487 opening prompt (written 2026-12-12 by leg 486)

You are the next leg of relay run `iptv-20261101-214120`.
- Worktree: `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`).
- Branch: `relay/iptv-20261101-214120`. Repo: `Omarmarei/test-project`.
- Lablo is a content-free IPTV player for Samsung and LG TVs. Phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)).
- Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## Git state to expect
- **No PR is open.** PR #19 was merged by the watcher (`4121a877`): the repo is private again, Vercel's deploy succeeded, and `https://lablo.net/v1/health` returns 200.
- **The branch is pushed:** `main` is merged in (`0bbd74aa`), then `ebd5e9d4` (94a3's passkey part and 95g's tick), then this handover's commit (local only).
- `git -C "<wt>" status` is clean apart from the gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated` and `dist/`.

## What leg 486 did (don't redo)
- **95g is done.** All 11 jobs that use the Playwright action dropped the Microsoft apt source and passed. 95f's second run after #17 took 13.3 min, every job under 14.
- **94a3, items 1 and 4 of its old "Left" list, are done** (all green). In `apps/admin/src/server/factors.ts`:
  - `PasskeyDeps` (`FactorDeps` plus `site`);
  - `beginPasskeyCheck`, `passkeyLogin`, `passkeyStepUp`;
  - `codeLogin`, `codeStepUp`;
  - `beginAddPasskey` and `addPasskey` (both `requireStepUp`);
  - `beginSetup` and `finishSetup`.
- **Its tests:**
  - `apps/admin/test/authenticator.ts`, a software passkey;
  - `factors.admin.test.ts`, 33 tests;
  - 19 mutants, all killed.
- The record is in RELAY.md under 94a3's "Done (leg 486)" and in leg 486's progress row.

## Your steps, in order
1. **94a3's "Left" item 1: the pages and server actions** (RELAY.md lines 3669-3719; the item is at line 3703). Read these first:
   - `apps/admin/src/app/{page.tsx,layout.tsx,admin.css}`, `src/ui/words.ts`, `src/server/headers.ts` (the CSP) and `src/server/gate.ts`;
   - the end of `factors.ts` (from `// --- Signing in and stepping up with a code`);
   - `docs/design/admin-panel.md` lines 73-101 ("Login layers").
2. **Item 2:** wire the lock alert and the new-factor alerts to `adminAlert(process.env, console.warn)` where the server actions build `PasskeyDeps` (`site` and `totpKey` come from `readAdminEnv`).
3. **Tick 94a3.** The passkey e2e (CDP virtual authenticator) belongs to 94a5. Then 94a4 (line 3720) and 94a5 (line 3732).

## What the pages must handle (found this leg)
- **`/setup`:** `finishSetup` reads the challenge before it takes it. A wrong TOTP code returns `{ refused: 'code' }` and leaves the challenge. So the page keeps the browser's registration answer and lets Omar retype only the code. Every other refusal (`token`, `challenge`, `passkey`) needs a fresh `beginSetup`, and with it a new QR.
- **Other refusals:**
  - `codeLogin` returns `{ refused: 'wrong' | 'locked' }`;
  - `addPasskey` and `beginAddPasskey` throw `StepUpNeeded`;
  - `passkeyLogin` returns null for any failure, and the reason is not shown.
- **`ffmpeg-debs` and `media-image`** still `apt-get update` against `packages.microsoft.com`. If one fails with the 403, give it 95g's drop.

## Environment
- Before pnpm or node: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
- Postgres tests: `LABLO_TEST_DATABASE=lablo_test_487`, `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_487`. E2E: `LABLO_E2E_PORT=5395`.
- **Scripts:** copy `C:/Users/Omarm/.claude/jobs/7c889535/tmp/{*.sh,*.py,*.mjs,*.cjs}` to your job tmp, then run `sed -i 's#jobs/7c889535/tmp#jobs/<yours>/tmp#g'` on them.
  - `gate.sh`: lint, typecheck and test, about 2 min. Under its load, `tools/fixtures/test/xtream-xmltv-core.test.ts` can time out; rerun it alone.
  - `mutants94a3.py`: this leg's mutant runner (controls first; a kill counts only when the named test is among the failed lines).

## Decisions taken (don't re-argue)
- Omar's CI decisions of 2026-12-11 (RELAY.md lines 3517-3523):
  - the watcher merges on green;
  - only the touched e2e specs run locally;
  - CI retries once, and a test that passes only on the retry becomes a RELAY item.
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
- Legs: cap 700; leg 487 is next.
