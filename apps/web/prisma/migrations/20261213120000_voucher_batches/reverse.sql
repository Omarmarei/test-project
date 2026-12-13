-- The reverse of migration.sql (RELAY step 94d), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261212130000_lablo_admin_tvs's reverse.sql. It drops the batches, the redeem-by dates and every
-- sealed code for good: the codes still redeem by their hashes, but the panel can't show them again.
BEGIN;
REVOKE UPDATE ("sealedCode", "sealKeyId") ON "Voucher" FROM lablo_admin;
REVOKE UPDATE ("closedAt") ON "Voucher" FROM lablo_admin;
REVOKE INSERT ("batchId", "index", "redeemBy") ON "Voucher" FROM lablo_admin;
REVOKE UPDATE ("closedAt") ON "VoucherBatch" FROM lablo_admin;
REVOKE INSERT ("id", "kind", "count", "maxUses", "name", "purpose", "notes", "redeemBy", "createdAt") ON "VoucherBatch" FROM lablo_admin;
REVOKE UPDATE ("adminSealedCode", "adminSealKeyId") ON "WebOrder" FROM lablo_admin;
REVOKE INSERT ("sealedCode", "sealKeyId") ON "Voucher" FROM lablo_admin;
ALTER TABLE "WebOrder" DROP CONSTRAINT "WebOrder_admin_sealed",
  DROP COLUMN "adminSealKeyId",
  DROP COLUMN "adminSealedCode";
ALTER TABLE "Voucher" DROP CONSTRAINT "Voucher_sealed",
  DROP CONSTRAINT "Voucher_batch_index",
  DROP CONSTRAINT "Voucher_batchId_fkey",
  DROP COLUMN "batchId",
  DROP COLUMN "closedAt",
  DROP COLUMN "index",
  DROP COLUMN "lastUsedAt",
  DROP COLUMN "redeemBy",
  DROP COLUMN "sealKeyId",
  DROP COLUMN "sealedCode";
DROP TABLE "VoucherBatch";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213120000_voucher_batches';
COMMIT;
