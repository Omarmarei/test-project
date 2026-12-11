-- The reverse of migration.sql (RELAY step 94a2), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`), after the admin
-- panel is taken down (its reads fail from here on). A later group's column grants are revoked by
-- that group's own reverse.sql first.
--
-- DROP ROLE refuses while the role holds a privilege in another database of the same server. In
-- production there is one; on a local or CI server, drop the other test databases first.
BEGIN;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM lablo_admin;
REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM lablo_admin;
REVOKE USAGE ON SCHEMA public FROM lablo_admin;
DO $$
BEGIN
  EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM lablo_admin', current_database());
END
$$;
DROP ROLE lablo_admin;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261211130000_lablo_admin_role';
COMMIT;
