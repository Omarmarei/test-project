-- AlterTable
ALTER TABLE "WebOrder" ADD COLUMN     "lockedTo" TEXT;

-- Written by hand (RELAY step 90e): Prisma's drift check doesn't see CHECK constraints, so the
-- tests that have Postgres refuse a broken row hold them, in apps/web/test/database.web.test.ts.

-- The only country whose TVs may redeem the order's code: an ISO 3166-1 alpha-2 code and nothing
-- more, or none. The letters are listed, so no collation can widen them.
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_lockedTo_country" CHECK ("lockedTo" IS NULL OR "lockedTo" ~ '^[ABCDEFGHIJKLMNOPQRSTUVWXYZ]{2}$');
