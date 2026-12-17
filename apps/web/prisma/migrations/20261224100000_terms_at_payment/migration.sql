-- What a buyer agreed to as they paid, and the state or province their tax goes by (docs/runbooks/licence.md).

-- AlterTable
ALTER TABLE "Licence" ADD COLUMN     "agreedAt" TIMESTAMP(3),
ADD COLUMN     "region" TEXT,
ADD COLUMN     "termsVersion" TEXT;

-- AlterTable
ALTER TABLE "PaymentStart" ADD COLUMN     "agreedAt" TIMESTAMP(3),
ADD COLUMN     "region" TEXT,
ADD COLUMN     "termsVersion" TEXT;

-- AlterTable
ALTER TABLE "WebOrder" ADD COLUMN     "agreedAt" TIMESTAMP(3),
ADD COLUMN     "region" TEXT,
ADD COLUMN     "termsVersion" TEXT;

-- Written by hand. The drift check doesn't see a CHECK, so database.web.test.ts holds a refusal test for each.
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_terms" CHECK (("termsVersion" IS NULL) = ("agreedAt" IS NULL) AND ("termsVersion" IS NULL OR "termsVersion" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')),
ADD CONSTRAINT "Licence_region" CHECK ("region" IS NULL OR ("country" IS NOT NULL AND "country" IN ('US', 'CA') AND "region" ~ '^[A-Z0-9]{1,3}$'));
ALTER TABLE "PaymentStart" ADD CONSTRAINT "PaymentStart_terms" CHECK (("termsVersion" IS NULL) = ("agreedAt" IS NULL) AND ("termsVersion" IS NULL OR "termsVersion" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')),
ADD CONSTRAINT "PaymentStart_region" CHECK ("region" IS NULL OR ("country" IS NOT NULL AND "country" IN ('US', 'CA') AND "region" ~ '^[A-Z0-9]{1,3}$'));
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_terms" CHECK (("termsVersion" IS NULL) = ("agreedAt" IS NULL) AND ("termsVersion" IS NULL OR "termsVersion" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')),
ADD CONSTRAINT "WebOrder_region" CHECK ("region" IS NULL OR ("country" IS NOT NULL AND "country" IN ('US', 'CA') AND "region" ~ '^[A-Z0-9]{1,3}$'));
