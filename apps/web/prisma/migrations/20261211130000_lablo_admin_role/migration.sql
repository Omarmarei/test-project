-- Written by hand (RELAY step 94a2, docs/design/admin-panel.md "Architecture"): the admin panel's
-- role on this database, `lablo_admin`. Prisma's drift check doesn't see roles or grants, so
-- apps/web/test/admin-role.web.test.ts holds them against Postgres.
--
-- It reads every table and writes none: each later group of step 94 grants, in its own migration,
-- only the columns its actions change. It is made with no login: Omar gives it one in production by
-- hand (psql's `\password`, docs/runbooks/admin.md), never in Neon's console, whose roles join
-- `neon_superuser` and could write every table.
--
-- A role belongs to the whole server, and a local or CI server holds several test databases, so a
-- `lablo_admin` that already exists is kept (`unique_violation` when two migrations make it at once).
DO $$
BEGIN
  CREATE ROLE lablo_admin NOLOGIN;
EXCEPTION
  WHEN duplicate_object OR unique_violation THEN NULL;
END
$$;

-- This database by its own name: it differs between production, the tests and the e2e.
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO lablo_admin', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO lablo_admin;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO lablo_admin;

-- The tables later migrations make stay readable: they are made by the same role as this one.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO lablo_admin;
