-- AlterTable
ALTER TABLE "Voucher" ADD COLUMN     "batchId" TEXT,
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "index" INTEGER,
ADD COLUMN     "lastUsedAt" TIMESTAMP(3),
ADD COLUMN     "redeemBy" TIMESTAMP(3),
ADD COLUMN     "sealKeyId" TEXT,
ADD COLUMN     "sealedCode" TEXT;

-- AlterTable
ALTER TABLE "WebOrder" ADD COLUMN     "adminSealKeyId" TEXT,
ADD COLUMN     "adminSealedCode" TEXT;

-- CreateTable
CREATE TABLE "VoucherBatch" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "maxUses" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" TEXT,
    "notes" TEXT,
    "redeemBy" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "VoucherBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Voucher_batchId_index_key" ON "Voucher"("batchId", "index");

-- AddForeignKey
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "VoucherBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Written by hand (RELAY step 94d1, docs/design/admin-panel.md "### 4. Activation codes" and
-- "## New data"). Every new column is nullable, so the code before this migration runs on it. The
-- drift check doesn't see a CHECK, so database.web.test.ts holds these by name:
--   a batch's kind is a voucher kind (`licence.ts`'s VOUCHER_KINDS), its counts positive (the CLI's
--   and the panel's caps are the code's);
--   a voucher has a batch and a number there (from 1) together, or neither;
--   a seal and its key's id go together, on a voucher and on an order.
ALTER TABLE "VoucherBatch" ADD CONSTRAINT "VoucherBatch_kind" CHECK ("kind" IN ('one', 'home', 'pass', 'lock'));
ALTER TABLE "VoucherBatch" ADD CONSTRAINT "VoucherBatch_counts" CHECK ("count" >= 1 AND "maxUses" >= 1);
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_batch_index" CHECK (("batchId" IS NULL AND "index" IS NULL) OR ("batchId" IS NOT NULL AND "index" IS NOT NULL AND "index" >= 1));
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_sealed" CHECK (("sealedCode" IS NULL) = ("sealKeyId" IS NULL));
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_admin_sealed" CHECK (("adminSealedCode" IS NULL) = ("adminSealKeyId" IS NULL));

-- The admin panel's writes for 94d1, as `lablo_admin` (the rules of 20261212120000_lablo_admin_desk:
-- each grant names the columns an action changes, and admin-role.web.test.ts holds them):
--   94b3's reissue seals its new code for the panel: the new voucher's "sealedCode" and "sealKeyId",
--   and the order's "adminSealedCode" and "adminSealKeyId".
GRANT INSERT ("sealedCode", "sealKeyId") ON "Voucher" TO lablo_admin;
GRANT UPDATE ("adminSealedCode", "adminSealKeyId") ON "WebOrder" TO lablo_admin;
--   94d2's batches: the panel makes a batch (its row, and its codes with their batch, number and
--   redeem-by date), and closes a batch or a code ("closedAt" on both; a code's "uses" as before).
GRANT INSERT ("id", "kind", "count", "maxUses", "name", "purpose", "notes", "redeemBy", "createdAt") ON "VoucherBatch" TO lablo_admin;
GRANT UPDATE ("closedAt") ON "VoucherBatch" TO lablo_admin;
GRANT INSERT ("batchId", "index", "redeemBy") ON "Voucher" TO lablo_admin;
GRANT UPDATE ("closedAt") ON "Voucher" TO lablo_admin;
--   94d3's key rotation: the panel re-seals a code that still redeems from an older key to the
--   current one (a voucher's "sealedCode" and "sealKeyId"; an order's two are granted above).
GRANT UPDATE ("sealedCode", "sealKeyId") ON "Voucher" TO lablo_admin;
