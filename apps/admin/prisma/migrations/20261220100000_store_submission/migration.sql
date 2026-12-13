-- CreateTable
CREATE TABLE "StoreSubmission" (
    "platform" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "sessionHash" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreSubmission_pkey" PRIMARY KEY ("platform","version")
);

-- Written by hand (RELAY step 94h2): the release tracker's form checks these too (releases.ts);
-- the database holds them for any other writer.
ALTER TABLE "StoreSubmission" ADD CONSTRAINT "StoreSubmission_platform" CHECK ("platform" IN ('tizen', 'webos'));
ALTER TABLE "StoreSubmission" ADD CONSTRAINT "StoreSubmission_version" CHECK ("version" ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$');
ALTER TABLE "StoreSubmission" ADD CONSTRAINT "StoreSubmission_status" CHECK ("status" IN ('submitted', 'review', 'rejected', 'approved', 'live', 'withdrawn'));
ALTER TABLE "StoreSubmission" ADD CONSTRAINT "StoreSubmission_note" CHECK (char_length("note") <= 500);

-- The admin database has explicit grants and no default privileges (20261211140000_admin_tables),
-- so the runtime role gets this table by name: the release tracker reads the submissions, and its
-- form adds one or moves it on (an upsert). The panel never deletes one. database.admin.test.ts
-- holds the grant.
GRANT SELECT, INSERT, UPDATE ON "StoreSubmission" TO lablo_admin_app;
