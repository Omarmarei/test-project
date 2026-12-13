-- CreateTable
CREATE TABLE "ConfigDraft" (
    "id" TEXT NOT NULL,
    "doc" TEXT NOT NULL,
    "baseId" TEXT NOT NULL,
    "baseIssuedAt" TIMESTAMP(3) NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sessionHash" TEXT NOT NULL,

    CONSTRAINT "ConfigDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConfigDraft_updatedAt_idx" ON "ConfigDraft"("updatedAt");

-- Written by hand (RELAY step 94g2): the panel makes a draft's id itself, "d" and 32 lowercase hex
-- characters (no sequence to grant), and a revision only moves forward from 0.
ALTER TABLE "ConfigDraft" ADD CONSTRAINT "ConfigDraft_id" CHECK ("id" ~ '^d[0-9a-f]{32}$');
ALTER TABLE "ConfigDraft" ADD CONSTRAINT "ConfigDraft_revision" CHECK ("revision" >= 0);

-- The admin database has explicit grants and no default privileges (20261211140000_admin_tables),
-- so the runtime role gets this table by name: the control page reads the drafts, saves one (an
-- insert, then updates) and discards one. database.admin.test.ts holds the grant.
GRANT SELECT, INSERT, UPDATE, DELETE ON "ConfigDraft" TO lablo_admin_app;
