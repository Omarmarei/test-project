-- The reverse of migration.sql (legal Task 13), by hand only (Prisma never runs this file): psql with
-- the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261226100000_consent_proof's reverse.sql. It drops the register's events and the reasons of
-- blocks: once one is written, running it is a destructive DB action (the owner's word). It fails
-- while a notice names no host (a code or a seller's) or is still `pending`: those rows must go
-- first, by the same word.
BEGIN;
DROP TABLE "TakedownEvent";
ALTER TABLE "Trial" DROP COLUMN "blockedWhy";
ALTER TABLE "Household" DROP COLUMN "frozenWhy";
ALTER TABLE "Takedown" DROP CONSTRAINT "Takedown_about", DROP CONSTRAINT "Takedown_named", DROP CONSTRAINT "Takedown_source", DROP CONSTRAINT "Takedown_facts",
DROP CONSTRAINT "Takedown_action",
ADD CONSTRAINT "Takedown_action" CHECK ("action" IN ('blocklist', 'kill', 'none')),
DROP COLUMN "about", DROP COLUMN "source", DROP COLUMN "facts", DROP COLUMN "known", DROP COLUMN "named",
ALTER COLUMN "host" SET NOT NULL;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261227100000_takedown_events';
COMMIT;
