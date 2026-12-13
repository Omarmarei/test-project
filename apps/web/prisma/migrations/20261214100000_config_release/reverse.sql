-- The reverse of migration.sql (RELAY step 94f1), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261213130000_price_book's reverse.sql. It drops every uploaded config release: the site then
-- serves its bundled file again, which the TVs refuse while they hold a newer release. Once a
-- release is uploaded, running it is a destructive DB action (Omar's word).
BEGIN;
DROP TABLE "ConfigRelease";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214100000_config_release';
COMMIT;
