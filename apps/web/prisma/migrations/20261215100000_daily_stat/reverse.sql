-- The reverse of migration.sql (RELAY step 94f2), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261214100000_config_release's reverse.sql. It drops the daily totals (the days whose telemetry
-- or sales rows have gone since can't be counted again), the jobs' last runs, and the channel of
-- every Paymentwall licence. Once production holds totals, running it is a destructive DB action
-- (Omar's word).
BEGIN;
DROP TABLE "DailyStat";
DROP TABLE "JobRun";
ALTER TABLE "Licence" DROP CONSTRAINT "Licence_channel";
ALTER TABLE "Licence" DROP COLUMN "channel";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215100000_daily_stat';
COMMIT;
