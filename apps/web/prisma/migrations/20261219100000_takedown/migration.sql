-- CreateTable
CREATE TABLE "Takedown" (
    "id" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "requester" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "receivedOn" DATE NOT NULL,
    "action" TEXT NOT NULL,
    "ruleId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Takedown_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Takedown_host_idx" ON "Takedown"("host");

-- Written by hand (RELAY step 94g4; admin-panel.md §9 "Takedown register"). The drift check doesn't
-- see a CHECK, so database.web.test.ts holds a refusal test for each: the id's form; the host as
-- `blocklistHost` writes it (a name's labels, an IPv4 address or a bracketed IPv6 one, lower case,
-- at most 253 characters); a requester and a reference of 1 to 200 characters with no control
-- character and not only spaces; a day from 2026; the action; a kill rule's id exactly when the
-- action is `kill`, in the config's rule-id form.
ALTER TABLE "Takedown" ADD CONSTRAINT "Takedown_id" CHECK ("id" ~ '^t[0-9a-f]{32}$'),
ADD CONSTRAINT "Takedown_host" CHECK ("host" ~ '^[a-z0-9_.:\[\]-]{1,253}$' AND "host" !~ '\.$'),
ADD CONSTRAINT "Takedown_requester" CHECK (char_length("requester") <= 200 AND btrim("requester") <> '' AND "requester" !~ '[[:cntrl:]]'),
ADD CONSTRAINT "Takedown_reference" CHECK (char_length("reference") <= 200 AND btrim("reference") <> '' AND "reference" !~ '[[:cntrl:]]'),
ADD CONSTRAINT "Takedown_day" CHECK ("receivedOn" >= DATE '2026-01-01'),
ADD CONSTRAINT "Takedown_action" CHECK ("action" IN ('blocklist', 'kill', 'none')),
ADD CONSTRAINT "Takedown_rule" CHECK (("action" = 'kill') = ("ruleId" IS NOT NULL) AND ("ruleId" IS NULL OR "ruleId" ~ '^[a-z0-9-]{1,40}$'));

-- The panel records a notice as `lablo_admin` (the rules of 20261212120000_lablo_admin_desk: each
-- grant names the columns an action writes, and admin-role.web.test.ts holds them). Every column
-- Prisma 7 writes on a create is granted (it writes each defaulted one). No UPDATE and no DELETE:
-- the register is a record, and a later action on the same host is a new row. It reads the table
-- through lablo_admin's default SELECT.
GRANT INSERT ("id", "host", "requester", "reference", "receivedOn", "action", "ruleId", "createdAt") ON "Takedown" TO lablo_admin;
