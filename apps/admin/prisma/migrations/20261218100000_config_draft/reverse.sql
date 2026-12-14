-- The reverse of migration.sql (RELAY step 94g2), by hand only (Prisma never runs this file): psql
-- with the admin database owner's URL (ADMIN_MIGRATE_URL). Every saved draft is gone afterwards; a
-- signed or uploaded config is not (those live in the main database's ConfigRelease). Run it before
-- 20261212200000_watch_closed's reverse.sql.
BEGIN;
DROP TABLE "ConfigDraft";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261218100000_config_draft';
COMMIT;
