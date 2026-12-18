-- The proof that an address for email updates had said yes (legal task 12): written when a
-- confirmed Subscriber row goes, kept 3 years after the updates stopped. A keyed hash, no address.

-- CreateTable
CREATE TABLE "ConsentProof" (
    "id" BIGSERIAL NOT NULL,
    "emailHash" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3) NOT NULL,
    "stoppedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsentProof_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConsentProof_emailHash_idx" ON "ConsentProof"("emailHash");

-- CreateIndex
CREATE INDEX "ConsentProof_stoppedAt_idx" ON "ConsentProof"("stoppedAt");

-- Written by hand. The drift check doesn't see a CHECK, so database.web.test.ts holds a refusal test:
-- the languages.
ALTER TABLE "ConsentProof" ADD CONSTRAINT "ConsentProof_lang" CHECK ("lang" IN ('en', 'ar', 'fr', 'es'));

-- The panel reads it through lablo_admin's default SELECT (20261211130000_lablo_admin_role) and
-- writes nothing here: a proof that could be changed would prove nothing.
