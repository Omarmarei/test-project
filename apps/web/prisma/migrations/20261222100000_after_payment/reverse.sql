-- The reverse of migration.sql, by hand only (Prisma never runs this file): psql with the URL of the
-- role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261221100000_site_notice's reverse.sql. It drops the issues' amounts and where a household's
-- licences went, and it fails on a payment with two issues: keep one of them first. Running it is a
-- destructive DB action (Omar's word).
BEGIN;
REVOKE UPDATE ("movedTo") ON "Household" FROM lablo_admin;
REVOKE UPDATE ("householdId", "tvIdHash") ON "Licence" FROM lablo_admin;
ALTER TABLE "PaymentIssue" DROP CONSTRAINT "PaymentIssue_kind",
  DROP CONSTRAINT "PaymentIssue_price",
  DROP COLUMN "amount",
  DROP COLUMN "currency";
DROP INDEX "PaymentIssue_store_refHash_kind_key";
CREATE UNIQUE INDEX "PaymentIssue_store_refHash_key" ON "PaymentIssue"("store", "refHash");
DROP INDEX "Household_movedTo_idx";
ALTER TABLE "Household" DROP CONSTRAINT "Household_movedTo",
  DROP COLUMN "movedTo";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222100000_after_payment';
COMMIT;
