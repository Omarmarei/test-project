# RELAY archive: phase-24-the-admin-panel

Finished steps of this section, moved here unchanged from RELAY.md. Each keeps its one-line entry there.

- [x] 94. **The admin panel (decision 21; spec `docs/design/admin-panel.md`).** **Done:** every part below is (checked in leg 668). About 27-34 legs. Starts after the steps 93 waited for (90b4, 90b5, 90c1, 90c2, 90e, 88). Each group is its own PR and follows the spec's "Verification" (per group, and its required tests, each able to fail on today's code) and "Assumptions to check in the legs". The CLI stays until the panel covers every command.
  - [x] 94a. **Base and login** (5-6 legs; done and live since leg 489): `apps/admin` (Next 16, own Vercel project), its boundary element (`test/lint-boundaries.test.ts`), the Access JWT check, the admin database, passkey + TOTP + recovery codes, sessions, step-up, audit, the `lablo_admin` role migration (NOLOGIN), CI's `admin` job added to `gate`, deploy. First check the spec's 94a assumptions (the lablo.net zone on Cloudflare; how roles are set up in production Neon). **Its code and tests can be built before Omar's setup; its deploy waits for his actions** (the Vercel project, DNS plus Cloudflare Access for `joudy.lablo.net`, the admin database, the `lablo_admin` password, enrolling his passkeys and TOTP): end that leg as needs-you then.
    - **The assumptions, checked (leg 479, 2026-12-11):**
      - **Cloudflare:** lablo.net's nameservers are Cloudflare's (`aragorn` and `vera.ns.cloudflare.com`). `joudy.lablo.net` doesn't resolve yet: the DNS record and the Access app are Omar's.
      - **Production Neon** (read only, `artifacts/479-tools/prod-roles.cjs`, gitignored): Postgres 17.12. The site logs in as `neondb_owner`, on both its direct and pooled URLs. That role has `CREATEROLE` and is a member of `neon_superuser`, which holds `pg_read_all_data` and `pg_write_all_data`. It owns all 17 tables. Database `neondb` grants CONNECT to PUBLIC. Roles: `cloud_admin`, `neon_service`, `neon_superuser`, `neondb_owner`, `token_roles`.
      - **What follows:**
        1. **The admin database is a separate Neon project**, not a second database in the site's project: `neondb_owner`, being in `neon_superuser`, can connect to every database of its own project.
        2. **`lablo_admin` is created by SQL in a migration**, run as `neondb_owner`. On Postgres 16+, the role that creates a role gets ADMIN on it, so Omar can later run `ALTER ROLE lablo_admin LOGIN PASSWORD …` as `neondb_owner`. **Never create it in Neon's console:** console roles join `neon_superuser`, which can write every table.
        3. **Roles are cluster-wide**, and local and CI servers hold several test databases. So `CREATE ROLE` sits in a `DO` block that skips a role that already exists.
    - **94a's parts** (leg 479; one PR for the whole group). The `plan-reviewer` pass (leg 479) found 11 gaps; each is folded into its part below as **Review:** lines.
    - [x] **94a1. The app's base and the Access check** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a2. The admin database and the `lablo_admin` role** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a3. Passkeys, TOTP, recovery codes and the setup token** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a4. Sessions, step-up, audit and the hardening** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
    - [x] **94a5. e2e, CI's `admin` job, the runbook and the PR** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94b. **Find and support desk** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94c. **TVs, countries, blocking and abuse** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94d. **Activation codes** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94e. **One price book** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94f. **Live config, home and reports** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94g. **Control room** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
  - [x] 94h. **The rest** Done; details: [docs/relay-archive/step-94-finished-parts.md](docs/relay-archive/step-94-finished-parts.md).
