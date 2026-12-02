-- CreateTable
CREATE TABLE "RemoteCode" (
    "codeHash" TEXT NOT NULL,
    "room" TEXT NOT NULL,
    "tvPk" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RemoteCode_pkey" PRIMARY KEY ("codeHash")
);

-- CreateIndex
CREATE INDEX "RemoteCode_expiresAt_idx" ON "RemoteCode"("expiresAt");
