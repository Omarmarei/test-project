-- CreateTable
CREATE TABLE "BuyerMail" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "orderId" TEXT,
    "householdId" TEXT,
    "gift" BOOLEAN NOT NULL DEFAULT false,
    "sealedCode" TEXT,
    "confirmTokenHash" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mailedAt" TIMESTAMP(3),
    "mailTries" INTEGER NOT NULL DEFAULT 0,
    "lostTokenHash" TEXT,
    "lostLinkAt" TIMESTAMP(3),

    CONSTRAINT "BuyerMail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuyerReminder" (
    "owner" TEXT NOT NULL,
    "recipientHash" TEXT NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "stage" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuyerReminder_pkey" PRIMARY KEY ("owner","recipientHash","endsAt","stage")
);

-- CreateIndex
CREATE UNIQUE INDEX "BuyerMail_orderId_key" ON "BuyerMail"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "BuyerMail_confirmTokenHash_key" ON "BuyerMail"("confirmTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "BuyerMail_lostTokenHash_key" ON "BuyerMail"("lostTokenHash");

-- CreateIndex
CREATE INDEX "BuyerMail_email_idx" ON "BuyerMail"("email");

-- CreateIndex
CREATE UNIQUE INDEX "BuyerMail_householdId_email_key" ON "BuyerMail"("householdId", "email");

-- CreateIndex
CREATE INDEX "BuyerReminder_endsAt_idx" ON "BuyerReminder"("endsAt");

-- AddForeignKey
ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "WebOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand (RELAY step 87a1): the rules schema.prisma can't say. Prisma's drift check
-- doesn't see CHECK constraints, so apps/web/test/database.web.test.ts tests each against Postgres.

-- A buyer's address belongs to one order or one household, never both, never neither.
ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_one_owner" CHECK (num_nonnulls("orderId", "householdId") = 1);

-- An address is kept trimmed and lower-cased, as `Subscriber`'s.
ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_email_lower" CHECK ("email" = lower(btrim("email")));

-- The four languages the mails are written in.
ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_lang" CHECK ("lang" IN ('en', 'ar', 'fr', 'es'));

ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_mailTries" CHECK ("mailTries" >= 0);

-- A household's row (a TV-store buyer) has none of an order's fields: no gift, no code to mail,
-- no "Lost your code?" link.
ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_order_fields" CHECK (
  "orderId" IS NOT NULL
  OR ("gift" = false AND "sealedCode" IS NULL AND "mailedAt" IS NULL AND "mailTries" = 0 AND "lostTokenHash" IS NULL AND "lostLinkAt" IS NULL)
);

-- An order's row needs no confirmation: the buyer typed the address on the page that sold the code.
ALTER TABLE "BuyerMail" ADD CONSTRAINT "BuyerMail_household_fields" CHECK (
  "householdId" IS NOT NULL OR ("confirmTokenHash" IS NULL AND "confirmedAt" IS NULL)
);

-- The two reminders: 30 and 7 days before the end.
ALTER TABLE "BuyerReminder" ADD CONSTRAINT "BuyerReminder_stage" CHECK ("stage" IN (30, 7));
