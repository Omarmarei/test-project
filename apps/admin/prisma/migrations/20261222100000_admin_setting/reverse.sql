-- The reverse of migration.sql (RELAY step 94h5b), by hand only (Prisma never runs this file): psql
-- with the admin database owner's URL (ADMIN_MIGRATE_URL). The reports go back to Cairo and Sunday
-- (the audit rows of each change stay). Run it before 20261220100000_store_submission's reverse.sql.
BEGIN;
DROP TABLE "AdminSetting";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222100000_admin_setting';
COMMIT;
