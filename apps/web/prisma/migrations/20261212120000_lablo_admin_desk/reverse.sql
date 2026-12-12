-- The reverse of migration.sql (RELAY step 94b), by hand only (Prisma never runs this file): psql
-- with the URL of the role that ran the migrations (production: `neondb_owner`). Run it before
-- 20261211130000_lablo_admin_role's reverse.sql. The desk's writes are refused from here on; its
-- reads stay.
BEGIN;
REVOKE DELETE ON "Subscriber" FROM lablo_admin;
REVOKE DELETE ON "Household" FROM lablo_admin;
REVOKE DELETE ON "Licence" FROM lablo_admin;
REVOKE DELETE ON "PaymentStart" FROM lablo_admin;
REVOKE DELETE ON "BuyerReminder" FROM lablo_admin;
REVOKE DELETE ON "SyncSlot" FROM lablo_admin;
REVOKE UPDATE ("sealedCode", "lostTokenHash", "lostLinkAt", "mailedAt", "mailTries") ON "BuyerMail" FROM lablo_admin;
REVOKE UPDATE ("codeHash") ON "WebOrder" FROM lablo_admin;
REVOKE INSERT ("codeHash", "kind", "maxUses", "uses", "createdAt") ON "Voucher" FROM lablo_admin;
REVOKE DELETE ON "BuyerMail" FROM lablo_admin;
REVOKE DELETE ON "Seat" FROM lablo_admin;
REVOKE UPDATE ("seatRemovals") ON "Household" FROM lablo_admin;
REVOKE UPDATE ("uses") ON "Voucher" FROM lablo_admin;
REVOKE UPDATE ("refundedAt") ON "Licence" FROM lablo_admin;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212120000_lablo_admin_desk';
COMMIT;
