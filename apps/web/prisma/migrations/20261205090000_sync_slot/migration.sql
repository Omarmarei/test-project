-- CreateTable
CREATE TABLE "SyncSlot" (
    "householdId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "rev" INTEGER NOT NULL,
    "blob" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SyncSlot_pkey" PRIMARY KEY ("householdId","slot")
);

-- CreateIndex
CREATE INDEX "SyncSlot_updatedAt_idx" ON "SyncSlot"("updatedAt");

-- AddForeignKey
ALTER TABLE "SyncSlot" ADD CONSTRAINT "SyncSlot_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand (RELAY step 80b2): Prisma's drift check doesn't see CHECK constraints, so the
-- tests that have Postgres refuse a broken row hold them, in apps/web/test/database.web.test.ts.

-- A slot's revision starts at 1 (a push on base 0 makes it), and its size is a byte count.
ALTER TABLE "SyncSlot" ADD CONSTRAINT "SyncSlot_rev_size" CHECK ("rev" >= 1 AND "size" >= 0);
