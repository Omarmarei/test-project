-- The reverse of migration.sql (RELAY step 94a2), by hand only (Prisma never runs this file): psql
-- with the admin database owner's URL (ADMIN_MIGRATE_URL), after the admin panel is taken down.
-- Every factor, session and audit row is gone afterwards: export the audit log first. Dropping the
-- whole admin database does the same.
--
-- DROP ROLE refuses while the role holds a privilege in another database of the same server. In
-- production there is one; on a local or CI server, drop the other test databases first.
BEGIN;
DROP TABLE "AdminPasskey", "AdminTotp", "AdminRecovery", "AdminSession", "AdminSetup", "AdminChallenge", "AdminAudit", "AdminFailure", "AdminLock";
DROP FUNCTION "AdminAudit_append_only"();
REVOKE USAGE ON SCHEMA public FROM lablo_admin_app;
DO $$
BEGIN
  EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM lablo_admin_app', current_database());
END
$$;
DROP ROLE lablo_admin_app;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261211140000_admin_tables';
COMMIT;
