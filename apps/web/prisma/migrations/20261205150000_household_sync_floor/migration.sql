-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "syncFloor" INTEGER NOT NULL DEFAULT 0;

-- Written by hand (RELAY step 80e3): Prisma's drift check doesn't see CHECK constraints, so the
-- tests that have Postgres refuse a broken row hold them, in apps/web/test/database.web.test.ts.

-- The highest sync revision the household's latest sweep deleted: 0 before any, never below.
ALTER TABLE "Household" ADD CONSTRAINT "Household_syncFloor" CHECK ("syncFloor" >= 0);
