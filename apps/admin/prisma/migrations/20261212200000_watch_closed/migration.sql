-- CreateTable
CREATE TABLE "WatchClosed" (
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "evidence" INTEGER NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchClosed_pkey" PRIMARY KEY ("kind","subject")
);

-- Written by hand (RELAY step 94c5): the admin database has explicit grants and no default
-- privileges (20261211140000_admin_tables), so the runtime role gets this table by name.
-- The watch page reads the closed flags, and Close adds one or moves it on (an upsert); a closed
-- flag is never deleted by the panel. database.admin.test.ts holds the grant.
GRANT SELECT, INSERT, UPDATE ON "WatchClosed" TO lablo_admin_app;
