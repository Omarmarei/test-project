-- One and Home (decision 20, RELAY steps 90b1 and 90b2). Production held no Licence, Voucher or
-- WebOrder row when this was written (leg 446, 2026-12-10); the reverse is reverse.sql beside it.

-- The kinds: `lifetime` is renamed `home`, and only a pass has an end.
ALTER TABLE "Licence" DROP CONSTRAINT "Licence_until_by_kind";
ALTER TABLE "WebOrder" DROP CONSTRAINT "WebOrder_kind";
UPDATE "Licence" SET "kind" = 'home' WHERE "kind" = 'lifetime';
UPDATE "Voucher" SET "kind" = 'home' WHERE "kind" = 'lifetime';
UPDATE "WebOrder" SET "kind" = 'home' WHERE "kind" = 'lifetime';
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_until_by_kind" CHECK (("kind" = 'pass') = ("until" IS NOT NULL));
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_kind" CHECK ("kind" IN ('pass', 'one', 'home', 'lifetime'));

-- The TV a One covers (Omar's Q1): the TV that paid for it or typed its code.
ALTER TABLE "Licence" ADD COLUMN "coveredTvIdHash" TEXT;

-- CreateTable
CREATE TABLE "PaymentStart" (
    "householdId" TEXT NOT NULL,
    "tvIdHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentStart_pkey" PRIMARY KEY ("householdId")
);
