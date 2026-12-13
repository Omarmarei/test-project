-- AlterTable
ALTER TABLE "Licence" ADD COLUMN     "amount" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "usd" DECIMAL(8,2);

-- AlterTable
ALTER TABLE "PaymentStart" ADD COLUMN     "amount" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "currency" TEXT;

-- AlterTable
ALTER TABLE "WebOrder" ADD COLUMN     "amount" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "usd" DECIMAL(8,2);

-- CreateTable
CREATE TABLE "PriceBook" (
    "id" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amount" TEXT NOT NULL,
    "usd" DECIMAL(8,2) NOT NULL,
    "validFrom" TIMESTAMPTZ(3) NOT NULL,
    "validTo" TIMESTAMPTZ(3),
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceBook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceCountry" (
    "country" TEXT NOT NULL,
    "lock" BOOLEAN NOT NULL DEFAULT false,
    "qrOnly" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceCountry_pkey" PRIMARY KEY ("country")
);

-- CreateTable
CREATE TABLE "PriceFloor" (
    "product" TEXT NOT NULL,
    "usd" DECIMAL(8,2) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceFloor_pkey" PRIMARY KEY ("product")
);

-- CreateTable
CREATE TABLE "PortalTask" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "priceId" TEXT NOT NULL,
    "doneAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortalTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PriceBook_product_channel_country_idx" ON "PriceBook"("product", "channel", "country");

-- CreateIndex
CREATE INDEX "PortalTask_priceId_idx" ON "PortalTask"("priceId");

-- AddForeignKey
ALTER TABLE "PortalTask" ADD CONSTRAINT "PortalTask_priceId_fkey" FOREIGN KEY ("priceId") REFERENCES "PriceBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand (RELAY step 94e, docs/design/admin-panel.md "### 6. One price book" and "## New
-- data"). Every new column on an older table is nullable, so the code before this migration runs
-- on it. The drift check sees neither a CHECK nor an EXCLUDE, so database.web.test.ts holds these
-- by name:
--   a price's product, channel, country (`*` or ISO-2), currency (ISO 4217) and amount (as
--   `LABLO_WEB_PRICES` writes it); its US dollar value positive, and the amount itself on a USD row
--   (a CASE, so a malformed amount is `PriceBook_amount`'s refusal, never a cast error); its period
--   never ends before it starts (a cancelled scheduled row is `validTo = validFrom`, an empty one);
--   two periods of one (product, channel, country) never overlap, even from two writes at once;
--   a country's flags name a country, never `*`; a floor is never under Paymentwall's US$0.30;
--   a portal task is for a store's channel and names its price's product and country;
--   a purchase's amount and currency go together, in the book's formats, and its country is ISO-2.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_product" CHECK ("product" IN ('one', 'home', 'upgrade'));
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_channel" CHECK ("channel" IN ('web', 'lg', 'samsung'));
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_country" CHECK ("country" = '*' OR "country" ~ '^[A-Z]{2}$');
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_currency" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_amount" CHECK ("amount" ~ '^[0-9]{1,6}\.[0-9]{2}$');
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_usd" CHECK ("usd" > 0 AND CASE WHEN "currency" <> 'USD' THEN true WHEN "amount" ~ '^[0-9]{1,6}\.[0-9]{2}$' THEN "usd" = "amount"::numeric ELSE true END);
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_period" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom");
ALTER TABLE "PriceBook" ADD CONSTRAINT "PriceBook_no_overlap" EXCLUDE USING gist ("product" WITH =, "channel" WITH =, "country" WITH =, tstzrange("validFrom", "validTo", '[)') WITH &&);
ALTER TABLE "PriceCountry" ADD CONSTRAINT "PriceCountry_country" CHECK ("country" ~ '^[A-Z]{2}$');
ALTER TABLE "PriceFloor" ADD CONSTRAINT "PriceFloor_product" CHECK ("product" IN ('one', 'home', 'upgrade'));
ALTER TABLE "PriceFloor" ADD CONSTRAINT "PriceFloor_usd" CHECK ("usd" >= 0.30);
ALTER TABLE "PortalTask" ADD CONSTRAINT "PortalTask_channel" CHECK ("channel" IN ('lg', 'samsung'));
ALTER TABLE "PortalTask" ADD CONSTRAINT "PortalTask_country" CHECK ("country" = '*' OR "country" ~ '^[A-Z]{2}$');
ALTER TABLE "PortalTask" ADD CONSTRAINT "PortalTask_product" CHECK ("product" IN ('one', 'home', 'upgrade'));
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_price" CHECK (("amount" IS NULL) = ("currency" IS NULL) AND ("amount" IS NULL OR "amount" ~ '^[0-9]{1,6}\.[0-9]{2}$') AND ("currency" IS NULL OR "currency" ~ '^[A-Z]{3}$'));
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_country" CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_price" CHECK (("amount" IS NULL) = ("currency" IS NULL) AND ("amount" IS NULL OR "amount" ~ '^[0-9]{1,6}\.[0-9]{2}$') AND ("currency" IS NULL OR "currency" ~ '^[A-Z]{3}$'));
ALTER TABLE "WebOrder" ADD CONSTRAINT "WebOrder_country" CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');
ALTER TABLE "PaymentStart" ADD CONSTRAINT "PaymentStart_price" CHECK (("amount" IS NULL) = ("currency" IS NULL) AND ("amount" IS NULL OR "amount" ~ '^[0-9]{1,6}\.[0-9]{2}$') AND ("currency" IS NULL OR "currency" ~ '^[A-Z]{3}$'));
ALTER TABLE "PaymentStart" ADD CONSTRAINT "PaymentStart_country" CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');

-- Egypt sells only through a TV's QR, as `sale.ts`'s `HOUSEHOLD_ONLY_COUNTRIES` did (step 90b4's
-- no-undercut rule): the book keeps that rule once it is in charge.
INSERT INTO "PriceCountry" ("country", "lock", "qrOnly") VALUES ('EG', false, true);

-- The admin panel's writes for 94e, as `lablo_admin` (the rules of 20261212120000_lablo_admin_desk:
-- each grant names the columns an action changes, and admin-role.web.test.ts holds them). Every
-- column Prisma 7 writes on a create is granted for INSERT (it writes each defaulted column). No
-- DELETE: a price is closed or cancelled through `validTo`, a task ticked through `doneAt`.
GRANT INSERT ("id", "product", "channel", "country", "currency", "amount", "usd", "validFrom", "validTo", "note", "createdAt") ON "PriceBook" TO lablo_admin;
GRANT UPDATE ("validTo") ON "PriceBook" TO lablo_admin;
GRANT INSERT ("country", "lock", "qrOnly", "updatedAt") ON "PriceCountry" TO lablo_admin;
GRANT UPDATE ("lock", "qrOnly", "updatedAt") ON "PriceCountry" TO lablo_admin;
GRANT INSERT ("product", "usd", "updatedAt") ON "PriceFloor" TO lablo_admin;
GRANT UPDATE ("usd", "updatedAt") ON "PriceFloor" TO lablo_admin;
GRANT INSERT ("id", "channel", "country", "product", "priceId", "doneAt", "createdAt") ON "PortalTask" TO lablo_admin;
GRANT UPDATE ("doneAt") ON "PortalTask" TO lablo_admin;
