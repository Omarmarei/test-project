-- Written by hand (RELAY step 100b, Android): the release tracker takes Android's store
-- submissions. The CHECK only widens: no row changes, and every row it held still passes. Prisma's
-- schema has no CHECKs, so the drift check doesn't see this; releases.admin.test.ts inserts an
-- `android` row.
ALTER TABLE "StoreSubmission" DROP CONSTRAINT "StoreSubmission_platform",
  ADD CONSTRAINT "StoreSubmission_platform" CHECK ("platform" IN ('tizen', 'webos', 'android'));
