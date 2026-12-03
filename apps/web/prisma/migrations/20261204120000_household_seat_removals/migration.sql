-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "seatRemovals" TIMESTAMP(3)[] DEFAULT ARRAY[]::TIMESTAMP(3)[];

-- Written by hand (RELAY step 78x4): Prisma's drift check doesn't see CHECK constraints, so the
-- tests that have Postgres refuse a broken row hold them, in apps/web/test/database.web.test.ts.

-- The times of a household's removals in the last 30 days: a list, never null, of times, never
-- null. How many it holds (at most 5) is the route's rule, read under the household row's lock.
ALTER TABLE "Household" ADD CONSTRAINT "Household_seatRemovals" CHECK ("seatRemovals" IS NOT NULL AND array_position("seatRemovals", NULL) IS NULL);
