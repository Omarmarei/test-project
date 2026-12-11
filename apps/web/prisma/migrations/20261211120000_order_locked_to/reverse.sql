-- The reverse of migration.sql (RELAY step 90e), by hand only (Prisma never runs this file): psql
-- with the database's URL, after deploying the code from before step 90e (that code never reads the
-- column). Every website code sold locked to a country then redeems anywhere.
BEGIN;
ALTER TABLE "WebOrder" DROP COLUMN "lockedTo";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261211120000_order_locked_to';
COMMIT;
