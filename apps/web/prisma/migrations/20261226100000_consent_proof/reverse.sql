-- The reverse of migration.sql, by hand only (Prisma never runs this file): psql with the URL of the
-- role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261225100000_tv_erase's reverse.sql. It deletes every kept proof of an address's yes: running it
-- is a destructive DB action (the owner's word).
BEGIN;
DROP TABLE "ConsentProof";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261226100000_consent_proof';
COMMIT;
