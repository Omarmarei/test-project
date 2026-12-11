# Lablo IPTV: relay leg 480 opening prompt (written 2026-12-11 by leg 479)

You are the next leg of relay run `iptv-20261101-214120`. Worktree `D:/Claude Code PlayGround/IPTV-relay-20261101-214120` (`<wt>` below), branch `relay/iptv-20261101-214120`, repo **`Omarmarei/test-project`** (private; the old `Omarmarei/Lablo` is the archived `Lablo-archive`; never create a repo named `Lablo`).

**Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in English, Arabic (RTL), French and Spanish, launching in the GCC and North America.
- **Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md)) builds **Lablo 1.1**. **v1** is git tag `v1` (`e67c6e1`): never move or delete it.
- Everything that waits on Omar is in `D:/Claude Code PlayGround/Lablo-docs/omar-checklist.md` (private repo `Omarmarei/Lablo-docs`): link it, don't copy it.
- Commit IDs and PR numbers written before 2026-12-10 are the archive's (`Lablo-docs/rewrite/commit-map.txt`). PR numbers here restart at #1 (**#16 is the latest, merged**; none open).

## What leg 479 did (don't redo)
- **Steps 88 and 90 ticked** after a check: every sub-part was merged and live.
- **Step 94a split into 94a1-94a5** (RELAY.md lines 6025-6139), with its two assumptions checked:
  - lablo.net is on Cloudflare.
  - Production Neon, read only: the site logs in as `neondb_owner`, a `neon_superuser` member. So the admin database is a **separate Neon project**, and `lablo_admin` is created **by SQL** in a migration.
  - Details in memory `iptv-admin-panel-build-gotchas`.
- **A `plan-reviewer` pass found 11 gaps.** All are folded into the parts as **Review:** lines. Read them: they change 94a2-94a5.
- **94a1 is done and committed (`99592167`), not yet in a PR.** The 94a PR will carry 94a1-94a5.
  - `apps/admin` (Next 16) with the Cloudflare Access JWT gate in `src/proxy.ts`, a nonce CSP and the security headers, and the env check (503 while the env is wrong, or holds the licence key, Paymentwall's keys or a config seed).
  - `@lablo/web/admin` (`apps/web/admin/index.ts` plus the package `exports`).
  - The `app-admin` boundary element and the admin no-outbound rule.
  - Tests: 28 in `apps/admin/test/`, plus `test/lint-boundaries.test.ts` and `test/lint-admin-outbound.test.ts`.
  - Green: lint, typecheck, the full `pnpm test` (559 files), and `pnpm --filter @lablo/admin build`.
- **Omar's new rule, checked in session `fae53b99`'s transcript** (his message at 18:51 UTC): "even production migration don't ask , proceed auto".
  - Now in CLAUDE.md ("Definition of done" 3, "Merge policy") and RELAY.md (Definition of done 3, and 94a5).
  - It reaches main with the 94a PR.
- **Omar's GitHub alert (Actions storage, 2 GB full).** On his choice ("Delete + shrink"), all 65 live CI artifacts were deleted: 38 in test-project, 27 in Lablo-archive.
  - `ci.yml` now uploads on failure only the failed tests' results (`artifacts/playwright-results/`, `artifacts/playwright-web-results/`), kept 1 day.
  - The gallery and phone screenshot uploads are gone.
  - In `99592167` too.

## Your steps, in order
1. `git -C "<wt>" status`: clean apart from gitignored `artifacts/` and `apps/admin/.next`. `log --oneline -3`: this handover's commit, `99592167`, `cf826291`.
2. **94a2, the admin database and the `lablo_admin` role.** Read RELAY.md lines 6064-6083 (its block, with its **Review:** lines) and memory `iptv-admin-panel-build-gotchas`. Then read the code it touches:
   - `apps/web/prisma.config.ts` (the pattern for a config that must not throw without its URL);
   - `apps/web/test/global-setup.web.ts` and `web-db.ts` (the pattern for `vitest.admin.config.ts`);
   - `apps/web/test/database.web.test.ts:72-95`;
   - one recent migration folder with its `reverse.sql` (`apps/web/prisma/migrations/20261211120000_order_locked_to`);
   - `apps/admin/src/server/env.ts` (the env check grows the two database refusals).

   What to build:
   - **The admin database:** `apps/admin/prisma/schema.prisma` and its migrations.
   - **Two roles there:** the owner runs migrations; a runtime role owns nothing.
   - **The `AdminAudit` trigger.**
   - **The main-database migration `lablo_admin`:**
     - a `DO` block catching `duplicate_object OR unique_violation`;
     - `format(…, current_database())` for CONNECT;
     - SELECT on all tables, plus `ALTER DEFAULT PRIVILEGES`;
     - `reverse.sql` with explicit REVOKEs.
   - **`test:admin`**, and the root vitest `exclude` of `**/*.admin.test.ts`.
   - **Admin `postinstall`/`build`:** they must not break the site's Vercel install.
3. **Then 94a3, 94a4 and 94a5**, in their own legs. **94a5 ends as needs-you** with Omar's setup list (the Vercel project, DNS and the Access app, the admin Neon project, the `lablo_admin` password by psql `\password`, enrolling his factors).
   - The role's production migration runs **without asking**: the pre-flight and a dry run first, then a query check.

## Git state to expect
- `<wt>` on `relay/iptv-20261101-214120` at this handover's commit, over `99592167` (94a1) and `cf826291` (the 94a split). It is 3 commits ahead of `origin/main` (`65ee374e`), all pushed while private. No PR is open. `core.hooksPath` = `.githooks`.
- **Environment:**
  - Before any pnpm or node tool: `export NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` (a literal D:/ path).
  - For e2e: `export LABLO_E2E_PORT=5395`. Web tests on Postgres: `export LABLO_TEST_DATABASE=lablo_test_480` (any `lablo_test_<x>`). The Docker containers `lablo-web-*` are up (Postgres 17 at 127.0.0.1:54329, user `lablo`, trust).
  - A single test file, from `<wt>` as cwd: `pnpm exec vitest run apps/admin/test/<file>` (unit), or `pnpm exec vitest run -c vitest.web.config.ts apps/web/test/<file>` (Postgres).
  - The admin build: `pnpm --filter @lablo/admin build` (about 30 s; the proxy shows as "Proxy (Middleware)").
- **Scripts** are in `C:/Users/Omarm/.claude/jobs/d0677c19/tmp/`. Copy them to your job tmp, then `sed -i 's#jobs/d0677c19/tmp#jobs/<yours>/tmp#g'`:
  - checks: `gate.sh` (lint, typecheck, test, each logged), `build.sh`, `build-web.sh`, `verify.sh`, `verify-web.sh`;
  - e2e: `e2e-some.sh <log> <specs…>`, `e2e-web-one.sh <log> "<specs> --project=…" [grep]`;
  - CI and deploy: `wait-ci.sh`, `wait-deploy.sh <sha>`; `pr-90e.md` is a PR body format.
  - The read-only production probes are `<wt>/artifacts/478-tools/prod-90e.cjs` (a migration's pre-flight and dry run) and `<wt>/artifacts/479-tools/prod-roles.cjs` (roles). Both are gitignored, and neither prints the URL.
- Logs carry colour codes: read them through `sed -e 's/\x1b\[[0-9;]*m//g'`.

## CI and the merge (the 94a PR, after 94a5)
**One `gh` visibility or merge call per Bash call, each in its own message.**
1. Push while private. Then scan, from `<wt>` as cwd: `node .github/scripts/secrets-scan.mjs --remotes --not origin/main` and `node .github/scripts/secrets-scan.mjs origin/main..HEAD` (exit 0 = clean).
2. Flip public: `gh repo edit Omarmarei/test-project --visibility public --accept-visibility-change-consequences`.
3. Open the PR: `gh pr create -R Omarmarei/test-project --base main --head relay/iptv-20261101-214120 --title … --body-file …`.
4. Wait with the **Monitor tool**: a `gh pr checks <N> -R … --json name,bucket --jq …` loop that prints each finished job and exits once nothing is pending and `gate` is present. Start it with `timeout 40 tail -f /dev/null;`. CI takes about 33 minutes and a Monitor lasts 30, so re-arm it.
5. **A failure:** `gh pr checks <N> -R … --json name,link,bucket`, then `gh run view <run> -R … --job <job> --log-failed`. The failed tests' traces are now the artifact `playwright-results-<shard>`. For a known flake, `gh run rerun <run> -R … --failed` while public. A flake that fails again on the rerun is a race: fix the spec.
6. **Green:**
   - If a production migration is needed: the pre-flight, then `prisma migrate deploy` (export `DATABASE_URL` from production.env's `DATABASE_URL_DIRECT` in the same Bash call, never printed), then a query check.
   - Merge without asking: `gh pr merge <N> -R Omarmarei/test-project --merge`. Check `gh api repos/Omarmarei/test-project/pulls/<N> --jq '"\(.merged) \(.merge_commit_sha)"'`.
   - Flip private, and check `gh repo view … --json visibility`.
7. **After a merge:** `wait-deploy.sh <merge sha>`, a live check, `git fetch`, `merge --ff-only origin/main`, a tick with a row at RELAY.md's end, a commit, a scan, and a push while private.

## Decisions taken (don't re-argue)
- **2026-12-11 18:51 UTC, Omar:** production migrations run without asking (verified in the transcript).
  - Still his word: production data writes, destructive DB actions (a `reverse.sql`, a `DROP`), and a deploy that isn't a merge to main.
  - A classifier block on `migrate deploy` is a tool block: end as needs-you naming it.
- **2026-12-11, Omar:** always merge without asking him. One PR per feature; step 94's groups are one PR each.
- **2026-12-11, Omar ("Delete + shrink"):** CI keeps only failed tests' results for 1 day.
- **Decision 21** (the admin panel at `joudy.lablo.net`): TV orders signed only on his PC; TV ID only, no MACs; passkey + TOTP + paper recovery codes; latest country, history and VPN signs; sealed codes readable in the panel. Spec: `docs/design/admin-panel.md`.
- **Leg 479's 94a choices:**
  - The admin database is a separate Neon project.
  - `lablo_admin` is created by SQL, never in the console.
  - The Access team origin is exactly `https://<team>.cloudflareaccess.com` on Vercel (a loopback http origin only off Vercel, for the e2e stand-in).
  - Keys are cached 10 min, refetched at most every 30 s, and stale for at most 1 h.
  - No `type` claim check (the aud check already refuses org tokens).
  - The email is compared without case.
  - The panel's words live in `apps/admin/src/ui/words.ts` (the no-hard-coded-text lint covers apps/**/*.tsx).
- **2026-12-10, step 90:** One (1 TV, US$12.99), Home (5 TVs, US$24.99). Egypt's price also sells as locked codes (`"lock": true`).

## Gotchas
- **The admin app:**
  - Next 16's `src/proxy.ts` runs on Node for every request, static files included.
  - Next's docs are local: `apps/web/node_modules/next/dist/docs/`.
  - In a test, `NextResponse.next({ request: { headers } })` shows as `x-middleware-request-<name>` headers.
  - Pages are `force-dynamic` (per-request nonce): no inline `style` attributes.
- **Node's WebCrypto `importKey('jwk')` accepts an RSA key with an empty modulus:** keep the base64url and 2048-bit checks.
- **Boundary tests:** an import that doesn't resolve lints clean, so pair every "allows" with a deep import that must fail. `@lablo/web/admin` resolves through the root tsconfig path.
- **The root vitest config includes `apps/*/{src,test}/**/*.test.ts`:** Postgres test files must be excluded by name (`*.admin.test.ts`), or the unit CI job (no database) fails.
- **CI's `changes.mjs`:** add `apps/admin/` to `NOT_TV` (line 69) in 94a5, or admin-only changes run the TV e2e shards. `test/ci-changes.test.ts:307-341` pins the outputs and `needs`.
- **The site's Vercel install runs every workspace package's scripts:** an admin `postinstall` that throws breaks lablo.net's deploy.
- **Production migration BEFORE the merge** when the code reads the new schema (Vercel's build runs no migration).
- **The legal text's structure is pinned** (`legal.test.ts`: 11 terms sections; `about-page.test.ts`).
- **A new TV button breaks older `-api` walks.** **Tizen main.js is at 492.0 of 500 KB.**
- **A Vitest worker crash is not a red test** (`ERR_IPC_CHANNEL_CLOSED`): rerun.
- **Background runs get reaped for memory while the leg is idle:** run heavy checks one at a time, in the foreground.
- **Patch scripts:** use Write (backslash escapes and heredocs get mangled); python with `newline=''`.
- **Known flakes:**
  - `player-media.spec.ts:937`, `live-preview.spec.ts:235/236`, `search-throttled.spec.ts`, `parental.spec.ts:71`;
  - under load: `channel-logos.spec.ts:121`, `backup-api.spec.ts:264`, `sync-tvs-api.spec.ts:666`, `phone-remote-api:2203`/`:2500`, `remote-page-api:2449`/`:2509`, `licence-phone-api:107`, `licence-household.spec.ts:131`.
- **The context check is at 270k.** Leg 479 reached it after the split, the review and 94a1. Log every output to a file and read only summaries; never grep `apps/web/src/generated`.
- **Shell:** foreground `sleep` is refused (use `timeout N tail -f /dev/null`); no `jq` (use `gh --jq`); no `cd X && …` compounds.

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
  4. the `lablo_admin` password (psql `\password`);
  5. `pnpm admin:setup`;
  6. enrolling his passkeys and authenticator;
  7. printing the recovery codes.
- **Prices:** `LABLO_WEB_PRICES` can be set now (runbook web.md "The website sale"); until then the live `/buy` is 404. Egypt's entry needs `"lock": true` to sell codes on the website. Samsung's DPI portal and Paymentwall need a `LABLO_HOME_UPGRADE` item.
- **Lawyer:** the terms changed for One and Home, plus the section "A country's price on our website" and a privacy line. Brief from lablo.net's `/terms` and `/privacy` (checklist "Counsel"). Step 94 will add privacy lines.
- **Seen, not fixed:** in Arabic the website's US price reads `$US 24.99` (the fix is LRI…PDI around it).
- **Samsung follow-up** (reopened ticket): Q3 with Checkout present; `sbox-checkoutapi` as DEV; `buyItem`'s answer for an owned Non-consumable. Record the answers in `Lablo-docs/store/payments-questions.md`.
- **Step 42's 8 h LG soak** stays open.
- **Drafts worth a native look:** the French and Spanish words; the Arabic One/Home sentences; the upgrade's words; 90e's lock lines.
- **Waiting on others:** Paymentwall's reply.
- **His next manual items** (omar-checklist): the lawyer brief; the Samsung Partner application and DPI bank details; French and Spanish reviewers; beta testers.
- **At the first paid sale:** Vercel Pro, Workers Paid with spend limits, Neon Launch if needed. **The config expires on 2027-06-07.**
- **Legs:** cap 700; leg 480 is next, 220 left. 94a: about 4-5 more legs (94a2 1, 94a3 1-2, 94a4 1, 94a5 1), then 94b-94h (about 22-28).
