# Lablo IPTV: relay leg 481 opening prompt (written 2026-12-11 by leg 480)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#16 is the latest, merged**; none open).

## What leg 480 did (don't redo)
**94a2 is done, committed as `6a969d3f` and pushed while private.** It is not in a PR yet: the 94a PR (after 94a5) carries 94a1-94a5. RELAY.md lines 6064-6095 hold the full record.
- **The admin database (`apps/admin/prisma`):**
  - 8 tables: `AdminPasskey`, `AdminTotp`, `AdminRecovery`, `AdminSession`, `AdminSetup`, `AdminAudit`, `AdminFailure`, `AdminLock`.
  - Migration `20261211140000_admin_tables` + `reverse.sql`, with the audit trigger `AdminAudit_append_only`. It refuses row UPDATE/DELETE and statement TRUNCATE with `P0001`, message "AdminAudit is append-only: <op> refused".
  - The runtime role `lablo_admin_app` (NOLOGIN, owns nothing) holds grants per table. `AdminSetup` gets SELECT+DELETE only: `pnpm admin:setup` writes the token as the **owner**.
  - `prisma.config.ts` reads `ADMIN_MIGRATE_URL` (the owner's URL) and never throws without it.
  - The admin `postinstall` is `prisma generate`; `build` generates both clients.
- **apps/web's migration `20261211130000_lablo_admin_role`** + `reverse.sql`: `lablo_admin` NOLOGIN, SELECT on every table, CONNECT, schema USAGE, and default privileges.
- **`pnpm test:admin`:**
  - `vitest.admin.config.ts`, plus `apps/admin/test/admin-db.ts` and `global-setup.admin.ts`.
  - The server comes from `ADMIN_MIGRATE_URL` or `apps/admin/.env` (gitignored; leg 480 copied `.env.example` there). The setup connects to the server's `postgres` database.
  - `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_<x>`. The root vitest excludes `**/*.admin.test.ts`.
  - `pnpm build:admin` added.
- **The env check (`apps/admin/src/server/env.ts`):**
  - `DATABASE_URL` and `ADMIN_DATABASE_URL` are required, and must log in as `lablo_admin` and `lablo_admin_app`.
  - On Vercel they must be on two servers (Neon's `-pooler` folded). `ADMIN_MIGRATE_URL` is refused.
  - `readAdminEnv` returns `databases: { main, admin }`. Tests share `apps/admin/test/good-env.ts` (`GOOD_ENV`).
- **Tests:** `database.admin.test.ts` 10, `apps/web/test/admin-role.web.test.ts` 5, `env.test.ts` 8.
- **Mutants:** 10, written first, all killed for the right reason, controls green (`mutants.py` in leg 480's job tmp).
- **Both `reverse.sql` tried** in a throwaway Postgres 17 as a non-superuser CREATEROLE owner, like `neondb_owner`. The migrations re-apply afterwards (`reverse-trial.sh`).
- **Green:** lint, typecheck, the full `pnpm test` (559 files), `pnpm build:admin`. One load flake in the full run passed alone (below).

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/`, `apps/admin/.next`, `apps/admin/.env` and `src/generated`. `log --oneline -3`: this handover's commit, `6a969d3f`, `3dcccdd5`.
2. **94a3: passkeys, TOTP, recovery codes and the setup token.** Read RELAY.md lines 6064-6124 (94a2's "For later parts" and 94a3's block with its **Review (ordering)** line) and memory `iptv-admin-panel-build-gotchas`. Then read:
   - `apps/admin/prisma/schema.prisma` (the tables you fill);
   - `apps/admin/src/server/env.ts` (add `LABLO_ADMIN_TOTP_KEY` and `LABLO_ADMIN_ORIGIN` to `ADMIN_ENV` and `good-env.ts`);
   - `apps/admin/test/database.admin.test.ts:1-50` (the `run(sql, 'runtime' | 'owner')` pattern);
   - `apps/web/admin/index.ts` and `apps/web/src/server/ntfy-alert.ts:51` (`alertFrom`, to export through the entry);
   - `apps/web/src/server/db.ts:1-40` (the pattern for the panel's `src/server/db.ts`, which doesn't exist yet).

   What to build:
   - `@simplewebauthn/server`, pinned to a version at least two weeks old. Check it loads under Smart App Control.
   - TOTP (our own RFC 6238, with AES-256-GCM sealing).
   - Recovery codes, `pnpm admin:setup` (as the owner, `ADMIN_MIGRATE_URL`), and `/setup`.
   - The session's creation and cookie, `requireStepUp`, and the ntfy alert through the entry.
   - The tables may still be reshaped inside `20261211140000_admin_tables`: no production admin database exists before 94a5.
3. **Then 94a4 and 94a5**, in their own legs. **94a5 ends as needs-you** with Omar's setup list.
   - The role's production migration runs **without asking**: the pre-flight and a dry run first, then a query check.
   - The query: `rolcanlogin/rolsuper/rolcreaterole/rolbypassrls` all false, and no `pg_auth_members` row with `member = 'lablo_admin'::regrole`. A row with `roleid = lablo_admin, member = neondb_owner, admin = true` is expected on PG16+.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over `6a969d3f` (94a2), `3dcccdd5`, `99592167` (94a1) and `cf826291`. Everything is pushed while private, ahead of `origin/main` (`65ee374e`). No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`.
  - Postgres tests: `export LABLO_TEST_DATABASE=lablo_test_481` and `LABLO_ADMIN_TEST_DATABASE=lablo_admin_test_481`.
  - The Docker containers `lablo-web-*` are up (Postgres 17 at 127.0.0.1:54329, user `lablo`, trust).
- **Single files, from `<wt>` as cwd:**
  - `pnpm exec vitest run apps/admin/test/<file>` (unit);
  - `pnpm test:admin` (admin Postgres);
  - `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>` (main Postgres).
- `pnpm build:admin` takes about 30 s; the proxy shows as "Proxy (Middleware)".
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/0c8e87de/tmp/`. Copy them to your job tmp, then `sed -i 's#jobs/0c8e87de/tmp#jobs/<yours>/tmp#g'` on the `.sh` and `.py` files:
  - checks: `gate.sh` (lint, typecheck, test, each logged), `build.sh`, `build-web.sh`, `verify.sh`, `verify-web.sh`;
  - e2e: `e2e-some.sh`, `e2e-web-one.sh`;
  - CI and deploy: `wait-ci.sh`, `wait-deploy.sh <sha>`; `pr-90e.md` is a PR body format;
  - `mutants.py` (a mutant runner: list, controls, restore) and `reverse-trial.sh` (a throwaway Neon-like Postgres).
  - Read-only production probes: `<wt>/artifacts/478-tools/prod-90e.cjs` and `<wt>/artifacts/479-tools/prod-roles.cjs <production.env> <wt>/apps/web` (production.env is `D:/My Secrets/Lablo/production.env`; neither prints the URL).
- Logs carry colour codes: read them through `sed -e 's/\x1b\[[0-9;]*m//g'`.

## CI and the merge (the 94a PR, after 94a5)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Push while private. Then scan, from `<wt>` as cwd: `node .github/scripts/secrets-scan.mjs --remotes --not origin/main` and `node .github/scripts/secrets-scan.mjs origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. Open the PR: `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. Wait with the **Monitor tool**: a `gh pr checks <N> -R … --json name,bucket --jq …` loop that prints each finished job and exits once nothing is pending and `gate` is present. Start it with `timeout 40 tail -f /dev/null;`. CI takes about 33 minutes and a Monitor lasts 30, so re-arm it.
5. **A failure:** `gh pr checks <N> -R … --json name,link,bucket`, then `gh run view <run> -R … --job <job> --log-failed`. A flake: `gh run rerun <run> -R … --failed` while public. A flake that fails again on the rerun is a race: fix the spec.
6. **Green:**
   - The production migration: the pre-flight, then `prisma migrate deploy` (export `DATABASE_URL` from production.env's `DATABASE_URL_DIRECT` in the same Bash call, never printed), then the role query.
   - Merge without asking: `gh pr merge <N> -R Omarmarei/test-project --merge`. Check `gh api repos/Omarmarei/test-project/pulls/<N> --jq '"\(.merged) \(.merge_commit_sha)"'`.
   - Flip private, and check `gh repo view … --json visibility`.
7. **After a merge:** `wait-deploy.sh <merge sha>`, a live check, `git fetch`, `merge --ff-only origin/main`, a tick with a row at RELAY.md's end, a commit, a scan, and a push while private.

## Decisions taken (don't re-argue)
- **2026-12-11 18:51 UTC, Omar:** production migrations run without asking.
  - Still his word: production data writes, destructive DB actions (a `reverse.sql`, a `DROP`), and a deploy that isn't a merge to main.
  - A classifier block on `migrate deploy` is a tool block: end as needs-you naming it.
- **2026-12-11, Omar:** always merge without asking him. One PR per feature; step 94's groups are one PR each.
- **2026-12-11, Omar ("Delete + shrink"):** CI keeps only failed tests' results for 1 day.
- **Decision 21** (the admin panel at `joudy.lablo.net`):
  - TV orders are signed only on his PC.
  - TV ID only, no MACs.
  - Passkey + TOTP + paper recovery codes.
  - Each TV's latest country, its history and VPN signs.
  - Sealed codes readable in the panel.
  - Spec: `docs/design/admin-panel.md`.
- **Leg 479's 94a choices:**
  - The admin database is a separate Neon project.
  - `lablo_admin` is created by SQL.
  - The Access origin is exactly `https://<team>.cloudflareaccess.com` on Vercel.
  - Keys are cached 10 min.
  - No `type` claim check.
  - The email is compared without case.
  - The panel's words live in `apps/admin/src/ui/words.ts`.
- **Leg 480's 94a2 choices:**
  - The admin database's runtime role is named `lablo_admin_app`.
  - The owner's URL is `ADMIN_MIGRATE_URL`, on Omar's PC and in tests only; the panel refuses it.
  - `AdminSetup` is written only by the owner.
  - The same-server refusal applies on Vercel only (the local e2e shares one server).
  - `test:admin`'s main database is deferred to 94b.
- **2026-12-10, step 90:** One (1 TV, US$12.99), Home (5 TVs, US$24.99). Egypt's price also sells as locked codes (`"lock": true`).

## Gotchas
- **Prisma 7's `migrate diff --from-empty --to-schema … --script` printed nothing** (exit 0, empty, even with `--output`).
  - Make a migration with `migrate dev --create-only --name x` against a scratch local database, then rename the folder's timestamp.
  - Drop the scratch database after. Leg 480 dropped `lablo_admin_scratch480`.
- **The 94a5 e2e and NOLOGIN:** the env check refuses users other than `lablo_admin`/`lablo_admin_app`, off Vercel too. The Postgres tests assert both roles are NOLOGIN on the shared local server. So the e2e must grant LOGIN in its setup and take it back in its teardown, or run its own Postgres.
- **On PG16+ a CREATEROLE creator gets a membership row on the role it makes:** check `member = role`, never "no row".
- **Roles are cluster-wide:** a `reverse.sql` DROP ROLE fails locally while other test databases hold grants. Try it in a throwaway container (`reverse-trial.sh`).
- **The admin app:**
  - Next 16's `src/proxy.ts` runs on Node for every request.
  - Next's docs are local: `apps/web/node_modules/next/dist/docs/`.
  - In tests, `NextResponse.next({ request: { headers } })` shows as `x-middleware-request-<name>` headers.
  - Pages are `force-dynamic` (per-request nonce): no inline `style` attributes.
- **Node's WebCrypto `importKey('jwk')` takes an RSA key with an empty modulus:** keep the base64url and 2048-bit checks.
- **Boundary tests:** an import that doesn't resolve lints clean, so pair every "allows" with a deep import that must fail.
- **The root vitest config includes `apps/*/{src,test}/**/*.test.ts`:** Postgres test files must be `*.admin.test.ts` or `*.web.test.ts`.
- **CI's `changes.mjs`:** add `apps/admin/` to `NOT_TV` (line 69) in 94a5. `test/ci-changes.test.ts:307-341` pins the outputs. The admin job's env needs `ADMIN_MIGRATE_URL` to the service.
- **The site's Vercel install runs every workspace package's scripts** (the admin `postinstall` is safe without a URL; keep it so).
- **Production migration BEFORE the merge** when the code reads the new schema.
- **The secrets scan flags `postgres://user:pass@host`** unless the host is local or `*.test`: use `.test` hosts for made-up URLs with passwords.
- **Known flakes:**
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235/236`, `search-throttled.spec.ts`, `parental.spec.ts:71`;
  - under load: `channel-logos.spec.ts:121`, `backup-api.spec.ts:264`, `sync-tvs-api.spec.ts:666`, `phone-remote-api:2203`/`:2500`, `remote-page-api:2449`/`:2509`, `licence-phone-api:107`, `licence-household.spec.ts:131`;
  - unit, under the full run's load: `apps/tv/src/vectors/relay-check.test.ts` "stops at once when room A ends" ("take answered false").
- **A Vitest worker crash is not a red test** (`ERR_IPC_CHANNEL_CLOSED`): rerun. **Tizen main.js is at 492.0 of 500 KB.**
- **Background runs get reaped while the leg is idle:** run heavy checks one at a time, in the foreground.
- **Patch scripts:** use Write; python with `newline=''`.
- **The context check is at 270k.** Log every output to a file and read only summaries; never grep `apps/*/src/generated`.
- **Shell:**
  - foreground `sleep` is refused (use `timeout N tail -f /dev/null`);
  - no `jq` (use `gh --jq`);
  - no `cd X && …` compounds;
  - a bare `cd` in Bash moves the session's working directory: `cd "<wt>" || exit 1` at the start of a call is fine.

## Working rules
- **Never call EnterWorktree. Never leave the leg with the repo public.**
- Production data writes and destructive DB actions need Omar's word each time. Production migrations don't (above).
- Answer Omar in the reply where he asks. A decision goes through AskUserQuestion (in his tab) or a numbered needs-you question.
- A peer session's relayed decision: verify it in that session's transcript, then write it into RELAY.md.
- **Never end a reply on a status line without a tool call**, unless a background command or Monitor is running.

## Carry-forward reminders for Omar
- **Admin panel (step 94):** his setup before 94a's deploy. The runbook (94a5) will list it in order:
  1. a Neon project for the admin database;
  2. the Vercel project and env for `apps/admin`;
  3. DNS and a Cloudflare Access app for `joudy.lablo.net`;
  4. the `lablo_admin` and `lablo_admin_app` passwords (psql `\password`);
  5. the admin migrations with `ADMIN_MIGRATE_URL`;
  6. `pnpm admin:setup`;
  7. enrolling his passkeys and authenticator;
  8. printing the recovery codes.
- **Prices:** `LABLO_WEB_PRICES` can be set now (runbook web.md "The website sale"); until then the live `/buy` is 404. Egypt's entry needs `"lock": true` to sell codes on the website. Samsung's DPI portal and Paymentwall need a `LABLO_HOME_UPGRADE` item.
- **Lawyer:** the terms changed for One and Home, plus the section "A country's price on our website" and a privacy line. Brief from lablo.net's `/terms` and `/privacy` (checklist "Counsel"). Step 94 will add privacy lines.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the fix is LRI…PDI around it).
- **Samsung follow-up** (reopened ticket): Q3 with Checkout present; `sbox-checkoutapi` as DEV; `buyItem`'s answer for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open.
- **Drafts worth a native look:** the French and Spanish words; the Arabic One/Home sentences; the upgrade's words; 90e's lock lines.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **No secret rotation is pending** (Omar 2026-12-10: no rotation reminders).
- **Legs:** cap 700; leg 481 is next, 219 left. 94a: about 3-4 more legs (94a3 1-2, 94a4 1, 94a5 1), then 94b-94h (about 22-28).
