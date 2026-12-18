-- A warning on one TV or one household (terms 20.3, legal Task 13). Only additions: four NULL
-- columns, CHECKs that every existing row passes, and grants.

-- Before the panel ends a licence for a breach (terms 20.2), it warns on the TV, with the reason and
-- a reasonable time to put things right: `warnWhy` (the block's closed list, `BLOCK_REASONS`) and
-- `warnUntil`, the date it runs to. The licence check carries it to the TV (the token's `warn`)
-- while `warnUntil` is ahead; the TV opens its Licence page with the words once a day until then.
-- A TV's own warning first, else its household's.
ALTER TABLE "Trial" ADD COLUMN "warnWhy" TEXT,
ADD COLUMN "warnUntil" TIMESTAMP(3);
ALTER TABLE "Household" ADD COLUMN "warnWhy" TEXT,
ADD COLUMN "warnUntil" TIMESTAMP(3);
ALTER TABLE "Trial" ADD CONSTRAINT "Trial_warn" CHECK (("warnWhy" IS NULL) = ("warnUntil" IS NULL) AND ("warnWhy" IS NULL OR "warnWhy" IN ('order', 'notice', 'security', 'misuse')));
ALTER TABLE "Household" ADD CONSTRAINT "Household_warn" CHECK (("warnWhy" IS NULL) = ("warnUntil" IS NULL) AND ("warnWhy" IS NULL OR "warnWhy" IN ('order', 'notice', 'security', 'misuse')));

-- The panel writes as `lablo_admin` (admin-role.web.test.ts holds each grant): both columns of a
-- warning, set and cleared together.
GRANT UPDATE ("warnWhy", "warnUntil") ON "Trial" TO lablo_admin;
GRANT UPDATE ("warnWhy", "warnUntil") ON "Household" TO lablo_admin;
