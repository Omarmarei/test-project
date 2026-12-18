-- Written by hand (RELAY step 100b, Android): Google Play joins the price book's channels and the
-- portal tasks'. Each CHECK only widens: no row changes, and every row it held still passes.
-- Prisma's schema has no CHECKs, so the drift check doesn't see this; database.web.test.ts inserts
-- a `google` price and portal task.
ALTER TABLE "PriceBook" DROP CONSTRAINT "PriceBook_channel",
  ADD CONSTRAINT "PriceBook_channel" CHECK ("channel" IN ('web', 'lg', 'samsung', 'google'));
ALTER TABLE "PortalTask" DROP CONSTRAINT "PortalTask_channel",
  ADD CONSTRAINT "PortalTask_channel" CHECK ("channel" IN ('lg', 'samsung', 'google'));
