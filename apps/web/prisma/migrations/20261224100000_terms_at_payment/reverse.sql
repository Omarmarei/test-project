-- The reverse of migration.sql, by hand only (Prisma never runs this file): psql with the URL of the
-- role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261223100000_terms_agreement's reverse.sql. It deletes what every buyer agreed to as they paid:
-- running it is a destructive DB action (Omar's word).
BEGIN;
ALTER TABLE "Licence" DROP COLUMN "termsVersion", DROP COLUMN "agreedAt", DROP COLUMN "region";
ALTER TABLE "PaymentStart" DROP COLUMN "termsVersion", DROP COLUMN "agreedAt", DROP COLUMN "region";
ALTER TABLE "WebOrder" DROP COLUMN "termsVersion", DROP COLUMN "agreedAt", DROP COLUMN "region";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261224100000_terms_at_payment';
COMMIT;
