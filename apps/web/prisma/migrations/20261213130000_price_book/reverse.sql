-- The reverse of migration.sql (RELAY step 94e), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261213120000_voucher_batches's reverse.sql. It drops the price book, its history and the
-- portal tasks for good, and what each purchase paid and where: once those columns hold data,
-- running it is a destructive DB action (Omar's word, RELAY 94e review line 10).
BEGIN;
REVOKE UPDATE ("doneAt") ON "PortalTask" FROM lablo_admin;
REVOKE INSERT ("id", "channel", "country", "product", "priceId", "doneAt", "createdAt") ON "PortalTask" FROM lablo_admin;
REVOKE UPDATE ("usd", "updatedAt") ON "PriceFloor" FROM lablo_admin;
REVOKE INSERT ("product", "usd", "updatedAt") ON "PriceFloor" FROM lablo_admin;
REVOKE UPDATE ("lock", "qrOnly", "updatedAt") ON "PriceCountry" FROM lablo_admin;
REVOKE INSERT ("country", "lock", "qrOnly", "updatedAt") ON "PriceCountry" FROM lablo_admin;
REVOKE UPDATE ("validTo") ON "PriceBook" FROM lablo_admin;
REVOKE INSERT ("id", "product", "channel", "country", "currency", "amount", "usd", "validFrom", "validTo", "note", "createdAt") ON "PriceBook" FROM lablo_admin;
ALTER TABLE "PaymentStart" DROP CONSTRAINT "PaymentStart_country",
  DROP CONSTRAINT "PaymentStart_price",
  DROP COLUMN "amount",
  DROP COLUMN "country",
  DROP COLUMN "currency";
ALTER TABLE "WebOrder" DROP CONSTRAINT "WebOrder_country",
  DROP CONSTRAINT "WebOrder_price",
  DROP COLUMN "amount",
  DROP COLUMN "country",
  DROP COLUMN "currency",
  DROP COLUMN "usd";
ALTER TABLE "Licence" DROP CONSTRAINT "Licence_country",
  DROP CONSTRAINT "Licence_price",
  DROP COLUMN "amount",
  DROP COLUMN "country",
  DROP COLUMN "currency",
  DROP COLUMN "usd";
DROP TABLE "PortalTask";
DROP TABLE "PriceFloor";
DROP TABLE "PriceCountry";
DROP TABLE "PriceBook";
-- The migration made it (the pre-flight found none before it); nothing else uses it.
DROP EXTENSION IF EXISTS btree_gist;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213130000_price_book';
COMMIT;
