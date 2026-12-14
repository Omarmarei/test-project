-- CreateTable
CREATE TABLE "SiteNotice" (
    "id" TEXT NOT NULL,
    "en" TEXT NOT NULL,
    "ar" TEXT,
    "fr" TEXT,
    "es" TEXT,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteNotice_startsAt_idx" ON "SiteNotice"("startsAt");

-- Written by hand (RELAY step 94h3; admin-panel.md §12 "Website notice banner"). The drift check
-- sees neither a CHECK nor an EXCLUDE, so database.web.test.ts holds a refusal test for each: the
-- id's form; each text 1 to 300 characters with no control character (one line) and not only
-- spaces, English required; a start from 2026 and an end not before it (an end equal to the start
-- is a notice cancelled before it began: an empty window, never shown); and no two windows that
-- overlap, so one notice at most is live at a time (a range's gist needs no extension).
ALTER TABLE "SiteNotice" ADD CONSTRAINT "SiteNotice_id" CHECK ("id" ~ '^n[0-9a-f]{32}$'),
ADD CONSTRAINT "SiteNotice_text" CHECK (
  char_length("en") <= 300 AND btrim("en") <> '' AND "en" !~ '[[:cntrl:]]'
  AND ("ar" IS NULL OR (char_length("ar") <= 300 AND btrim("ar") <> '' AND "ar" !~ '[[:cntrl:]]'))
  AND ("fr" IS NULL OR (char_length("fr") <= 300 AND btrim("fr") <> '' AND "fr" !~ '[[:cntrl:]]'))
  AND ("es" IS NULL OR (char_length("es") <= 300 AND btrim("es") <> '' AND "es" !~ '[[:cntrl:]]'))
),
ADD CONSTRAINT "SiteNotice_window" CHECK ("startsAt" >= TIMESTAMPTZ '2026-01-01 00:00:00+00' AND ("endsAt" IS NULL OR "endsAt" >= "startsAt"));
ALTER TABLE "SiteNotice" ADD CONSTRAINT "SiteNotice_no_overlap" EXCLUDE USING gist (tstzrange("startsAt", "endsAt", '[)') WITH &&);

-- The panel sets and ends a notice as `lablo_admin` (the rules of 20261212120000_lablo_admin_desk:
-- each grant names the columns an action writes, and admin-role.web.test.ts holds them). Every
-- column Prisma 7 writes on a create is granted (it writes each defaulted one); an end writes
-- `endsAt` alone, on a notice live at the new one's start too. No DELETE: a notice ended stays as
-- the record of what the site said and when. It reads the table through lablo_admin's default
-- SELECT; the site reads it as the app's own role.
GRANT INSERT ("id", "en", "ar", "fr", "es", "startsAt", "endsAt", "createdAt") ON "SiteNotice" TO lablo_admin;
GRANT UPDATE ("endsAt") ON "SiteNotice" TO lablo_admin;
