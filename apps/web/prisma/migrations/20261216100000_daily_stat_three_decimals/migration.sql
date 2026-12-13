-- Three decimals for the daily money totals (RELAY step 94f6, leg 534's finding): KWD, BHD and OMR
-- have three, and DECIMAL(14,2) rounded them in the totals, the sales page and the VAT export.

-- AlterTable
ALTER TABLE "DailyStat" ALTER COLUMN "sum" SET DATA TYPE DECIMAL(16,3);
