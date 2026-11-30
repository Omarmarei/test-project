-- CreateTable
CREATE TABLE "Trial" (
    "tvIdHash" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockFrom" TIMESTAMP(3),

    CONSTRAINT "Trial_pkey" PRIMARY KEY ("tvIdHash")
);

-- CreateTable
CREATE TABLE "Household" (
    "id" TEXT NOT NULL,
    "authHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Seat" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "tvIdHash" TEXT NOT NULL,
    "labelNonce" TEXT NOT NULL,
    "labelCt" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Seat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Licence" (
    "id" BIGSERIAL NOT NULL,
    "householdId" TEXT,
    "tvIdHash" TEXT,
    "kind" TEXT NOT NULL,
    "until" TIMESTAMP(3),
    "store" TEXT NOT NULL,
    "receiptHash" TEXT NOT NULL,
    "voucherHash" TEXT,
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Licence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Voucher" (
    "codeHash" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "maxUses" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Voucher_pkey" PRIMARY KEY ("codeHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "Seat_tvIdHash_key" ON "Seat"("tvIdHash");

-- CreateIndex
CREATE INDEX "Seat_householdId_idx" ON "Seat"("householdId");

-- CreateIndex
CREATE INDEX "Licence_householdId_idx" ON "Licence"("householdId");

-- CreateIndex
CREATE INDEX "Licence_tvIdHash_idx" ON "Licence"("tvIdHash");

-- CreateIndex
CREATE INDEX "Licence_voucherHash_idx" ON "Licence"("voucherHash");

-- CreateIndex
CREATE UNIQUE INDEX "Licence_store_receiptHash_key" ON "Licence"("store", "receiptHash");

-- AddForeignKey
ALTER TABLE "Seat" ADD CONSTRAINT "Seat_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Seat" ADD CONSTRAINT "Seat_tvIdHash_fkey" FOREIGN KEY ("tvIdHash") REFERENCES "Trial"("tvIdHash") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_tvIdHash_fkey" FOREIGN KEY ("tvIdHash") REFERENCES "Trial"("tvIdHash") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_voucherHash_fkey" FOREIGN KEY ("voucherHash") REFERENCES "Voucher"("codeHash") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand (RELAY step 71a): the rules schema.prisma can't say. Tested against Postgres
-- in apps/web/test/database.web.test.ts.

-- A licence has exactly one owner: a household, or the TV that redeemed a voucher before it had a Lablo code.
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_one_owner" CHECK (num_nonnulls("householdId", "tvIdHash") = 1);

-- A pass has an end; a lifetime licence has none.
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_until_by_kind" CHECK (("kind" = 'lifetime') = ("until" IS NULL));

-- A voucher's licence names its voucher; a store's names none.
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_voucher_by_store" CHECK (("store" = 'voucher') = ("voucherHash" IS NOT NULL));

-- A voucher allows at least one use, and is never used more often than it allows.
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_uses_within_max" CHECK ("maxUses" >= 1 AND "uses" >= 0 AND "uses" <= "maxUses");
