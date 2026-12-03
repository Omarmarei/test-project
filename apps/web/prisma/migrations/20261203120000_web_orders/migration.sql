-- CreateTable
CREATE TABLE "WebOrder" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "refHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),

    CONSTRAINT "WebOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WebOrder_codeHash_key" ON "WebOrder"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "WebOrder_refHash_key" ON "WebOrder"("refHash");

-- CreateIndex
CREATE INDEX "WebOrder_createdAt_idx" ON "WebOrder"("createdAt");

-- Written by hand (RELAY step 78w2): the rules schema.prisma can't say. Tested against Postgres
-- in apps/web/test/database.web.test.ts.

-- An order sells a pass or lifetime.
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_kind" CHECK ("kind" IN ('pass', 'lifetime'));

-- A paid or refunded order names Paymentwall's reference for it.
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_ref_when_settled" CHECK ("refHash" IS NOT NULL OR ("paidAt" IS NULL AND "refundedAt" IS NULL));
