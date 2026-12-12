-- The reverse of migration.sql (RELAY step 94c5), by hand only (Prisma never runs this file): psql
-- with the admin database owner's URL (ADMIN_MIGRATE_URL). Every closed flag is gone afterwards,
-- so the watch page shows them all again. Run it before the first migration's reverse.sql.
BEGIN;
DROP TABLE "WatchClosed";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212200000_watch_closed';
COMMIT;
