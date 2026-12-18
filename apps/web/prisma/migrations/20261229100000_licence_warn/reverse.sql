-- The reverse of migration.sql (legal Task 13), by hand only (Prisma never runs this file): psql with
-- the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261228100000_licence_stop's reverse.sql. It drops the warnings on TVs and households: once one
-- is written, running it is a destructive DB action (the owner's word), and their TVs are no longer
-- told.
BEGIN;
REVOKE UPDATE ("warnWhy", "warnUntil") ON "Trial" FROM lablo_admin;
REVOKE UPDATE ("warnWhy", "warnUntil") ON "Household" FROM lablo_admin;
ALTER TABLE "Trial" DROP CONSTRAINT "Trial_warn", DROP COLUMN "warnWhy", DROP COLUMN "warnUntil";
ALTER TABLE "Household" DROP CONSTRAINT "Household_warn", DROP COLUMN "warnWhy", DROP COLUMN "warnUntil";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261229100000_licence_warn';
COMMIT;
