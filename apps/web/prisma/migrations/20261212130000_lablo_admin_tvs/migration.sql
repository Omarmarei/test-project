-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "frozenAt" TIMESTAMP(3),
ADD COLUMN     "lastRefusedJoinAt" TIMESTAMP(3),
ADD COLUMN     "refusedJoins" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Trial" ADD COLUMN     "blockedAt" TIMESTAMP(3),
ADD COLUMN     "country" TEXT,
ADD COLUMN     "failedCodes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "failedTryAt" TIMESTAMP(3),
ADD COLUMN     "lastAppVersion" TEXT,
ADD COLUMN     "lastCheckAt" TIMESTAMP(3),
ADD COLUMN     "storeCountry" TEXT,
ADD COLUMN     "vpnSeenAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Voucher" ADD COLUMN     "failedTries" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "TvCountry" (
    "tvIdHash" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checks" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TvCountry_pkey" PRIMARY KEY ("tvIdHash","country")
);

-- CreateTable
CREATE TABLE "PaymentIssue" (
    "id" BIGSERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "refHash" TEXT NOT NULL,
    "householdId" TEXT,
    "tvIdHash" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentIssue_store_refHash_key" ON "PaymentIssue"("store", "refHash");

-- AddForeignKey
ALTER TABLE "TvCountry" ADD CONSTRAINT "TvCountry_tvIdHash_fkey" FOREIGN KEY ("tvIdHash") REFERENCES "Trial"("tvIdHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- Written by hand (RELAY step 94c1, docs/design/admin-panel.md "### 3. TVs, countries, blocking
-- and abuse" and "## New data"). A country is the geo header's two capital letters, never more,
-- like "Trial_lockCountry"; the drift check doesn't see a CHECK, so database.web.test.ts holds
-- these by name.
ALTER TABLE "Trial" ADD CONSTRAINT "Trial_country" CHECK ("country" IS NULL OR "country" ~ '^[ABCDEFGHIJKLMNOPQRSTUVWXYZ]{2}$');
ALTER TABLE "Trial" ADD CONSTRAINT "Trial_storeCountry" CHECK ("storeCountry" IS NULL OR "storeCountry" ~ '^[ABCDEFGHIJKLMNOPQRSTUVWXYZ]{2}$');
ALTER TABLE "TvCountry" ADD CONSTRAINT "TvCountry_country" CHECK ("country" ~ '^[ABCDEFGHIJKLMNOPQRSTUVWXYZ]{2}$');

-- The admin panel's writes for 94c, as `lablo_admin` (the rules of 20261212120000_lablo_admin_desk:
-- each grant names the columns an action changes, and admin-role.web.test.ts holds them):
--   block or unblock a TV: Trial's "blockedAt" (the lock on a TV row comes with it);
--   freeze or unfreeze a household: Household's "frozenAt";
--   and 94b3's reissue still makes its new code's voucher: Prisma 7's create writes every column
--   with a default too, so the new "failedTries" joins that INSERT grant (it writes 0);
--   the erase (94b4) keeps a payment issue (94c3a) but clears whose it was: PaymentIssue's
--   "householdId" and "tvIdHash".
GRANT UPDATE ("blockedAt") ON "Trial" TO lablo_admin;
GRANT UPDATE ("frozenAt") ON "Household" TO lablo_admin;
GRANT INSERT ("failedTries") ON "Voucher" TO lablo_admin;
GRANT UPDATE ("householdId", "tvIdHash") ON "PaymentIssue" TO lablo_admin;
