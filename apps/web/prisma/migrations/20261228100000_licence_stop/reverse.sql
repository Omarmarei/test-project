-- The reverse of migration.sql (legal Task 13), by hand only (Prisma never runs this file): psql with
-- the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261227100000_takedown_events's reverse.sql. It drops the stops of licences: once one is
-- written, running it is a destructive DB action (the owner's word), and those licences count
-- again with no end.
BEGIN;
REVOKE UPDATE ("stoppedAt") ON "Licence" FROM lablo_admin;
ALTER TABLE "Licence" DROP CONSTRAINT "Licence_stop", DROP COLUMN "stoppedAt", DROP COLUMN "stopEnds";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261228100000_licence_stop';
COMMIT;
