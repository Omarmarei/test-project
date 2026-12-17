-- The reverse of migration.sql, by hand only (Prisma never runs this file): psql with the URL of the
-- role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261222100000_after_payment's reverse.sql. It deletes every TV's kept agreement: running it is a
-- destructive DB action (Omar's word).
BEGIN;
DROP TABLE "TermsAgreement";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261223100000_terms_agreement';
COMMIT;
