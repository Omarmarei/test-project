-- AlterTable
ALTER TABLE "Trial" ADD COLUMN     "lockCountry" TEXT;

-- Written by hand (RELAY step 78x3): Prisma's drift check doesn't see CHECK constraints, so the
-- tests that have Postgres refuse a broken row hold them, in apps/web/test/database.web.test.ts.

-- The country a TV's trial began in: an ISO 3166-1 alpha-2 code and nothing more, only with the
-- lock-on date it was written with. The letters are listed, so no collation can widen them.
ALTER TABLE "Trial" ADD CONSTRAINT "Trial_lockCountry" CHECK ("lockCountry" IS NULL OR ("lockFrom" IS NOT NULL AND "lockCountry" ~ '^[ABCDEFGHIJKLMNOPQRSTUVWXYZ]{2}$'));
