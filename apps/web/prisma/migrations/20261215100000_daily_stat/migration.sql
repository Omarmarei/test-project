-- The admin panel's daily totals and the jobs' last runs (RELAY step 94f2), and the channel of a
-- Paymentwall licence (review line 5).

-- AlterTable
ALTER TABLE "Licence" ADD COLUMN     "channel" TEXT;

-- CreateTable
CREATE TABLE "DailyStat" (
    "day" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "key" TEXT NOT NULL DEFAULT '',
    "count" INTEGER NOT NULL,
    "sum" DECIMAL(14,2),

    CONSTRAINT "DailyStat_pkey" PRIMARY KEY ("day","metric","key")
);

-- CreateTable
CREATE TABLE "JobRun" (
    "name" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "finishedAt" TIMESTAMPTZ(3),
    "ok" BOOLEAN,
    "counts" JSONB,
    "error" TEXT,
    "state" JSONB,

    CONSTRAINT "JobRun_pkey" PRIMARY KEY ("name")
);

-- The shapes (RELAY step 94f2). The drift check doesn't see a CHECK, so database.web.test.ts holds a
-- refusal test for each. `DailyStat_metric` lists `DAILY_METRICS` (src/server/daily-stats.ts).
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_channel" CHECK ("channel" IS NULL OR ("channel" IN ('web', 'lg') AND "store" = 'paymentwall'));
ALTER TABLE "DailyStat" ADD CONSTRAINT "DailyStat_metric" CHECK ("metric" IN ('day.done', 'trials', 'tvs.active', 'tvs.blocked', 'households.frozen', 'sales', 'sales.usd', 'refunds', 'refunds.usd', 'orders', 'telemetry.tvs', 'funnel', 'play', 'stall', 'crash', 'capability', 'epg')),
ADD CONSTRAINT "DailyStat_key" CHECK (char_length("key") <= 120),
ADD CONSTRAINT "DailyStat_count" CHECK ("count" >= 0);
ALTER TABLE "JobRun" ADD CONSTRAINT "JobRun_name" CHECK ("name" ~ '^[a-z][a-z0-9-]{0,31}$'),
ADD CONSTRAINT "JobRun_finished" CHECK (("ok" IS NULL) = ("finishedAt" IS NULL)),
ADD CONSTRAINT "JobRun_error" CHECK ("error" IS NULL OR char_length("error") <= 200);

-- The panel reads both through lablo_admin's default SELECT; it writes neither.
