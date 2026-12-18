-- After a payment (docs/runbooks/licence.md, "When a payment goes wrong"): what the server couldn't
-- settle by itself keeps its amount, one payment can have more than one issue, and a household's
-- licences can move to another one.

-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "movedTo" TEXT;

-- AlterTable
ALTER TABLE "PaymentIssue" ADD COLUMN     "amount" TEXT,
ADD COLUMN     "currency" TEXT;

-- DropIndex
DROP INDEX "PaymentIssue_store_refHash_key";

-- CreateIndex
CREATE UNIQUE INDEX "PaymentIssue_store_refHash_kind_key" ON "PaymentIssue"("store", "refHash", "kind");

-- CreateIndex
CREATE INDEX "Household_movedTo_idx" ON "Household"("movedTo");

-- Written by hand. The drift check doesn't see a CHECK, so database.web.test.ts holds a refusal test
-- for each: an issue's kinds; its price as `Licence_price`; a household moved to itself.
ALTER TABLE "PaymentIssue" ADD CONSTRAINT "PaymentIssue_kind" CHECK ("kind" IN ('blocked', 'under_floor', 'paid_twice', 'samsung_cancelled', 'unknown_order', 'refund_asked', 'paid_late')),
ADD CONSTRAINT "PaymentIssue_price" CHECK (("amount" IS NULL) = ("currency" IS NULL) AND ("amount" IS NULL OR "amount" ~ '^[0-9]{1,6}\.[0-9]{2}$') AND ("currency" IS NULL OR "currency" ~ '^[A-Z]{3}$'));
ALTER TABLE "Household" ADD CONSTRAINT "Household_movedTo" CHECK ("movedTo" <> "id");

-- The panel moves licences as `lablo_admin` (the rules of 20261212120000_lablo_admin_desk: each
-- grant names the columns an action changes, and admin-role.web.test.ts holds them): a licence's
-- owner, and where the household it leaves went.
GRANT UPDATE ("householdId", "tvIdHash") ON "Licence" TO lablo_admin;
GRANT UPDATE ("movedTo") ON "Household" TO lablo_admin;
