-- The reverse of migration.sql, by hand only (Prisma never runs this file): psql with the URL of the
-- role that ran the migrations (production: `neondb_owner`). It takes the grants back; no data
-- changes, but the panel's household erase then fails until the code before it is deployed.
BEGIN;
REVOKE UPDATE ("country", "storeCountry", "lastAppVersion", "lastCheckAt", "vpnSeenAt", "failedCodes", "failedTryAt") ON "Trial" FROM lablo_admin;
REVOKE DELETE ON "TvCountry" FROM lablo_admin;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261225100000_tv_erase';
COMMIT;
