-- A licence from a stopped code (terms 9.3, legal Task 13). Only additions: two NULL columns, a
-- CHECK that every existing row passes, and a grant.

-- The panel stops a seller's code that was sold against the terms (9.1): the code closes, and each
-- licence it already gave is marked `stoppedAt`. The first check after that which tells a TV the
-- licence is ending writes `stopEnds` (that check plus 30 days, protocol's STOP_NOTICE_DAYS); from
-- then on the licence counts until `stopEnds` and no longer. Only from a voucher: a store's
-- purchase is never stopped this way.
ALTER TABLE "Licence" ADD COLUMN "stoppedAt" TIMESTAMP(3),
ADD COLUMN "stopEnds" TIMESTAMP(3);
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_stop" CHECK (("stoppedAt" IS NULL OR "store" = 'voucher') AND ("stopEnds" IS NULL OR ("stoppedAt" IS NOT NULL AND "stopEnds" > "stoppedAt")));

-- The panel writes as `lablo_admin` (admin-role.web.test.ts holds each grant): the stop's date
-- only; the site's check writes `stopEnds`.
GRANT UPDATE ("stoppedAt") ON "Licence" TO lablo_admin;
