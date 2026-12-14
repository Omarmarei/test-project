-- The reverse of migration.sql (RELAY step 94h2), by hand only (Prisma never runs this file): psql
-- with the admin database owner's URL (ADMIN_MIGRATE_URL). Every recorded store status is gone
-- afterwards (the audit rows of each change stay). Run it before 20261218100000_config_draft's
-- reverse.sql.
BEGIN;
DROP TABLE "StoreSubmission";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261220100000_store_submission';
COMMIT;
