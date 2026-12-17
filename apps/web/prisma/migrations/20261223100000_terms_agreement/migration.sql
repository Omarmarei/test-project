-- What a TV agreed to at its setup, and when (src/server/agreements.ts): the licence check brings it.

-- CreateTable
CREATE TABLE "TermsAgreement" (
    "tvIdHash" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "agreedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "country" TEXT,
    "storeCountry" TEXT,

    CONSTRAINT "TermsAgreement_pkey" PRIMARY KEY ("tvIdHash","kind","version")
);

-- AddForeignKey
ALTER TABLE "TermsAgreement" ADD CONSTRAINT "TermsAgreement_tvIdHash_fkey" FOREIGN KEY ("tvIdHash") REFERENCES "Trial"("tvIdHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- Written by hand. The drift check doesn't see a CHECK, so database.web.test.ts holds a refusal test
-- for each: the kinds, the version's form, the languages, and countries as two capital letters.
ALTER TABLE "TermsAgreement" ADD CONSTRAINT "TermsAgreement_kind" CHECK ("kind" IN ('terms', 'abroad')),
ADD CONSTRAINT "TermsAgreement_version" CHECK ("version" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
ADD CONSTRAINT "TermsAgreement_lang" CHECK ("lang" IN ('en', 'ar', 'fr', 'es')),
ADD CONSTRAINT "TermsAgreement_countries" CHECK (("country" IS NULL OR "country" ~ '^[A-Z]{2}$') AND ("storeCountry" IS NULL OR "storeCountry" ~ '^[A-Z]{2}$'));

-- The panel reads it through lablo_admin's default SELECT (20261211130000_lablo_admin_role) and
-- writes nothing here: a proof that could be changed would prove nothing.
