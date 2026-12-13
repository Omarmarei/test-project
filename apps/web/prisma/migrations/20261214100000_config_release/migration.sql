-- CreateTable
CREATE TABLE "ConfigRelease" (
    "id" TEXT NOT NULL,
    "doc" TEXT NOT NULL,
    "sig" TEXT NOT NULL,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "keyId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConfigRelease_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConfigRelease_issuedAt_key" ON "ConfigRelease"("issuedAt");

-- The release's shape (RELAY step 94f1). The drift check doesn't see a CHECK, so
-- database.web.test.ts holds a refusal test for each.
ALTER TABLE "ConfigRelease" ADD CONSTRAINT "ConfigRelease_id" CHECK ("id" ~ '^r[0-9a-f]{32}$'),
ADD CONSTRAINT "ConfigRelease_sig" CHECK ("sig" ~ '^[A-Za-z0-9_-]{86}$'),
ADD CONSTRAINT "ConfigRelease_key" CHECK ("keyId" ~ '^[A-Za-z0-9_-]{43}$'),
ADD CONSTRAINT "ConfigRelease_period" CHECK ("expiresAt" > "issuedAt");

-- The panel reads releases through lablo_admin's default SELECT; 94g's upload adds its INSERT.
