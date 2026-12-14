-- The reverse of migration.sql (RELAY step 94g4), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261214100000_config_release's reverse.sql. It drops the takedown register: once a notice is
-- recorded, running it is a destructive DB action (Omar's word), and the register is the proof of
-- how each notice was handled.
BEGIN;
DROP TABLE "Takedown";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261219100000_takedown';
COMMIT;
