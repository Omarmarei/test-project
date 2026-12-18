-- The reverse of migration.sql (RELAY step 100b), by hand only (Prisma never runs this file): psql
-- with the admin database owner's URL (ADMIN_MIGRATE_URL). It narrows the CHECK back, so it fails
-- while an `android` submission exists; deleting those first is a destructive DB action (the owner's
-- word). Run it before 20261222100000_admin_setting's reverse.sql.
BEGIN;
ALTER TABLE "StoreSubmission" DROP CONSTRAINT "StoreSubmission_platform",
  ADD CONSTRAINT "StoreSubmission_platform" CHECK ("platform" IN ('tizen', 'webos'));
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261223100000_android_platform';
COMMIT;
