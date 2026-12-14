-- The control room's upload (RELAY step 94g1; admin-panel.md §9): the panel stores a signed
-- config release as `lablo_admin` (the rules of 20261212120000_lablo_admin_desk: each grant names
-- the columns an action writes, and admin-role.web.test.ts holds them). Every column Prisma 7
-- writes on a create is granted (it writes each defaulted one). No UPDATE and no DELETE: nothing
-- edits a release, and a rollback is a new, newer one.
GRANT INSERT ("id", "doc", "sig", "issuedAt", "expiresAt", "keyId", "note", "createdAt") ON "ConfigRelease" TO lablo_admin;
