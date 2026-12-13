-- CreateTable
CREATE TABLE "AdminSetting" (
    "id" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "weekStart" INTEGER NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminSetting_pkey" PRIMARY KEY ("id")
);

-- Written by hand (RELAY step 94h5b): the settings form checks these too (report-settings.ts, which
-- also asks Intl whether it knows the zone); the database holds them for any other writer.
ALTER TABLE "AdminSetting" ADD CONSTRAINT "AdminSetting_id" CHECK ("id" = 'reports');
ALTER TABLE "AdminSetting" ADD CONSTRAINT "AdminSetting_zone" CHECK ("zone" ~ '^[A-Za-z][A-Za-z0-9_+/-]{1,63}$');
ALTER TABLE "AdminSetting" ADD CONSTRAINT "AdminSetting_weekStart" CHECK ("weekStart" BETWEEN 0 AND 6);

-- The admin database has explicit grants and no default privileges (20261211140000_admin_tables),
-- so the runtime role gets this table by name: the pages read the setting, and the settings form
-- adds it or changes it (an upsert). The panel never deletes it. database.admin.test.ts holds the
-- grant.
GRANT SELECT, INSERT, UPDATE ON "AdminSetting" TO lablo_admin_app;
