-- The reverse of migration.sql (RELAY step 90b2), by hand only (Prisma never runs this file): psql
-- with the database's URL, then deploy the code from before step 90b1. It stops (the old CHECK
-- refuses, and the transaction rolls back) while a One or an upgrade exists: those have no old name.
BEGIN;
DROP TABLE "PaymentStart";
ALTER TABLE "Licence" DROP COLUMN "coveredTvIdHash";
ALTER TABLE "Licence" DROP CONSTRAINT "Licence_until_by_kind";
ALTER TABLE "WebOrder" DROP CONSTRAINT "WebOrder_kind";
UPDATE "Licence" SET "kind" = 'lifetime' WHERE "kind" = 'home';
UPDATE "Voucher" SET "kind" = 'lifetime' WHERE "kind" = 'home';
UPDATE "WebOrder" SET "kind" = 'lifetime' WHERE "kind" = 'home';
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_until_by_kind" CHECK (("kind" = 'lifetime') = ("until" IS NULL));
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_kind" CHECK ("kind" IN ('pass', 'lifetime'));
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261210120000_one_and_home';
COMMIT;
