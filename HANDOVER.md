# Lablo IPTV: relay leg 482 opening prompt (written 2026-12-11 by leg 481)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>`), branch `relay/iptv-20261101-214120`, repo `Omarmarei/test-project` (private). Lablo: a content-free IPTV player for Samsung/LG TVs; phase 2 builds 1.1 ([docs/PLAN-2.md](docs/PLAN-2.md)). Omar's waiting items: `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md`.

## What leg 481 did (don't redo)
- **Filed the inbox** (then deleted it): Omar's three CI decisions of 2026-12-11 and **step 95 (faster CI)** are RELAY.md **lines 3515-3549** (phase 25, placed before phase 24 so it comes next). Commit `37bea785`.
- **Archived RELAY.md** with `relay_archive.py`: 1985 KB to 889 KB, finished steps in `docs/relay-archive/`, check passed.
- **94a3 partial**, commit `ce0f6e33` (pushed while private). The record and the ordered "Left" list are under 94a3 at RELAY.md **lines 3635-3662**. Built: `AdminChallenge` (inside the first admin migration), the env's `LABLO_ADMIN_ORIGIN` / `LABLO_ADMIN_TOTP_KEY` / ntfy-on-Vercel, `totp.ts`, `secrets.ts`, `session.ts`, `db.ts`, `factors.ts` (with the 5-failure code lock), `alerts.ts`, `setup-token.ts`, `passkeys.ts`, `pnpm admin:setup`, `@simplewebauthn/server` 14.1.0 + `browser` 14.0.0. Green: lint, typecheck, the full `pnpm test`, `pnpm test:admin` (24), `pnpm build:admin`.
- **Late inbox:** leg 481 read the inbox only after starting 94a3's reading, so it finished a green 94a3 chunk before turning to 95. The progress row says so.

## Your step: 95a (CI shape), then 95b-95f over the next legs
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env`, `src/generated`. `log --oneline -3`: this handover's commit, `ce0f6e33`, `37bea785`.
2. Read RELAY.md lines 3515-3549 (decisions 1-3 and 95a-95f). Then read for 95a: `.github/workflows/ci.yml` (485 lines; grep for the job you change and read only that), `playwright.config.ts` (63), `playwright.web.config.ts` (101; `tv-helpers` at 38-42), `.github/scripts/changes.mjs` (99; `NOT_TV` at 69), `test/ci-changes.test.ts:307-341`.
3. **The PR for step 95 also carries 94a1, 94a2 and 94a3's committed part.** That is fine: nothing deploys `apps/admin` yet. Before arming that PR:
   - apply the `lablo_admin` role migration (`apps/web/prisma/migrations/20261211130000_lablo_admin_role`) to production, without asking: the read-only pre-flight, a rolled-back dry run, `prisma migrate deploy` (`DATABASE_URL` from `D:/My Secrets/Lablo/production.env`'s `DATABASE_URL_DIRECT`, exported in the same Bash call, never printed);
   - then the role query from 94a5's block: `rolcanlogin/rolsuper/rolcreaterole/rolbypassrls` all false, and no `pg_auth_members` row with `member = 'lablo_admin'::regrole`.
   - 95a may also add 94a5's `admin` job (its own job in `gate`'s `needs`; env `ADMIN_MIGRATE_URL` to a Postgres service; `apps/admin/` into `NOT_TV`), so `pnpm test:admin` runs in CI from this PR on.
4. **Getting it home (decision 1):** scan, flip public (one `gh` call per Bash call), `gh pr create`, then arm the PR instead of waiting for CI: `python "C:/Users/Omarm/.claude/skills/relay/relay.py" pr --run iptv-20261101-214120 --number <N> --feature "<…>" --min-checks <wait-ci.sh's count> --private-after --deploy-status --health-url <wait-deploy.sh's URL>`. Read both values from `C:/Users/Omarm/.claude/jobs/0abf4725/tmp/wait-ci.sh` and `wait-deploy.sh`. After arming, no further commits or pushes until the merge notice. **Locally (decision 2):** lint, typecheck, the full `pnpm test`, `pnpm build:tv`, and only the e2e specs the change touches.
5. **After 95's PR merges:** finish 94a3 from its "Left" list (passkey login and step-up, `finishSetup` with a software authenticator in the Postgres tests, then `/setup` and `/login` pages, the alerts wired, mutants), then 94a4 and 94a5. 94a5 ends as needs-you with Omar's setup list.

## Environment
- Before pnpm/node: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`. Postgres tests: `LABLO_TEST_DATABASE=lablo_test_482`, `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_482`. E2E: `LABLO_E2E_PORT=5395`. Docker `lablo-web-*` containers are up (Postgres 17 at 127.0.0.1:54329).
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/0abf4725/tmp/` (`gate.sh`, `build.sh`, `verify*.sh`, `e2e-some.sh`, `e2e-web-one.sh`, `wait-ci.sh`, `wait-deploy.sh`, `mutants.py`, `reverse-trial.sh`, `pr-90e.md`). Copy them to your job tmp, then `sed -i 's#jobs/0abf4725/tmp#jobs/<yours>/tmp#g'` on the `.sh` and `.py` files.
- Read-only production probes: `<wt>/artifacts/478-tools/prod-90e.cjs`, `<wt>/artifacts/479-tools/prod-roles.cjs <production.env> <wt>/apps/web`.

## Gotchas found this leg (the rest are in memory)
- **`apps/admin` may not name `fetch`, even as a default parameter** (lint `no-restricted-globals`). Leave `send` out so that apps/web's `alertFrom` makes the request.
- **Raw node-postgres `Date` parameters into Prisma `DateTime` columns** store local time: send `toISOString()`. Saved to memory (`iptv-admin-panel-build-gotchas`), with the runtime-role Prisma client pattern for tests.
- **The known e2e flakes** are listed under 95c (RELAY.md, phase 25).

## Decisions taken (don't re-argue)
- **2026-12-11, Omar's CI decisions** (RELAY.md lines 3517-3523):
  - the watcher merges on green;
  - only the touched e2e specs run locally;
  - CI retries a failed e2e test once (after 95b).
- **Production migrations run without asking.** Production data writes, destructive DB actions and non-merge deploys still need his word. One PR per feature.
- **Decision 21** (the admin panel at `joudy.lablo.net`): spec `docs/design/admin-panel.md`.
- **Leg 481's 94a3 choices:**
  - WebAuthn challenges live in the database (`AdminChallenge`, once, 5 min). A setup's TOTP secret is sealed in its challenge row.
  - Every sign-in (passkey, TOTP or recovery) counts as a step-up, so after a recovery code Omar can enrol a new factor.
  - `pnpm admin:setup` works even when factors exist: the owner's login is the root of trust, and the command is the way back in.
  - Recovery codes are 16 Crockford characters (80 bits), hashed with SHA-256.
  - No attestation is asked of passkeys.
  - The ntfy topic is required on Vercel only.

## Carry-forward reminders for Omar
- Admin panel setup before 94a's deploy (the runbook lists it in 94a5): a Neon project; the Vercel project and env (now also `LABLO_ADMIN_ORIGIN`, `LABLO_ADMIN_TOTP_KEY` from `openssl rand -hex 32`, `LABLO_ALERT_NTFY_URL`); DNS and Cloudflare Access; the two role passwords; the admin migrations; `pnpm admin:setup`; enrolling his passkeys and authenticator; printing the codes.
- `LABLO_WEB_PRICES` can be set now (the live `/buy` is 404 until then). The lawyer brief (One/Home terms, the country-price section). The Arabic `$US 24.99` display (seen, not fixed). The Samsung follow-up ticket. Step 42's 8 h LG soak. Native reviews of fr/es and the Arabic One/Home lines. Paymentwall's reply. At the first paid sale: Vercel Pro, Workers Paid, Neon Launch. The config expires 2027-06-07. No secret rotation is pending.
- Legs: cap 700; leg 482 is next.
