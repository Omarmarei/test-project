-- The reverse of migration.sql (RELAY step 100b), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). It narrows the two
-- CHECKs back, so it fails while a `google` price or portal task exists; deleting those first is a
-- destructive DB action (the owner's word).
BEGIN;
ALTER TABLE "PortalTask" DROP CONSTRAINT "PortalTask_channel",
  ADD CONSTRAINT "PortalTask_channel" CHECK ("channel" IN ('lg', 'samsung'));
ALTER TABLE "PriceBook" DROP CONSTRAINT "PriceBook_channel",
  ADD CONSTRAINT "PriceBook_channel" CHECK ("channel" IN ('web', 'lg', 'samsung'));
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261230100000_google_channel';
COMMIT;
