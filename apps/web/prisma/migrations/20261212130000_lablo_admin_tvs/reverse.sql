-- The reverse of migration.sql (RELAY step 94c), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261212120000_lablo_admin_desk's reverse.sql. It drops what 94c records about TVs (their
-- countries, blocks, freezes and abuse counts, and the payment issues) for good.
BEGIN;
REVOKE UPDATE ("householdId", "tvIdHash") ON "PaymentIssue" FROM lablo_admin;
REVOKE INSERT ("failedTries") ON "Voucher" FROM lablo_admin;
REVOKE UPDATE ("frozenAt") ON "Household" FROM lablo_admin;
REVOKE UPDATE ("blockedAt") ON "Trial" FROM lablo_admin;
DROP TABLE "PaymentIssue";
DROP TABLE "TvCountry";
ALTER TABLE "Voucher" DROP COLUMN "failedTries";
ALTER TABLE "Trial" DROP CONSTRAINT "Trial_storeCountry",
  DROP CONSTRAINT "Trial_country",
  DROP COLUMN "blockedAt",
  DROP COLUMN "country",
  DROP COLUMN "failedCodes",
  DROP COLUMN "failedTryAt",
  DROP COLUMN "lastAppVersion",
  DROP COLUMN "lastCheckAt",
  DROP COLUMN "storeCountry",
  DROP COLUMN "vpnSeenAt";
ALTER TABLE "Household" DROP COLUMN "frozenAt",
  DROP COLUMN "lastRefusedJoinAt",
  DROP COLUMN "refusedJoins";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212130000_lablo_admin_tvs';
COMMIT;
