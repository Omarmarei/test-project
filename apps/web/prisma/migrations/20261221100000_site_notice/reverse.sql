-- The reverse of migration.sql (RELAY step 94h3), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261219100000_takedown's reverse.sql. It drops the notice banner's table and every notice in it
-- (the site then shows none): once a notice is set, running it is a destructive DB action (Omar's
-- word).
BEGIN;
DROP TABLE "SiteNotice";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261221100000_site_notice';
COMMIT;
