-- Why a company was discarded, kept on that line of the history so it survives a recovery.
-- Adds only: companies discarded before stay without a reason. The table's grants and policies cover the new columns.
ALTER TABLE "atelier"."Activity" ADD COLUMN "discardReason" TEXT, ADD COLUMN "discardNote" TEXT;
ALTER TABLE "atelier"."Activity" ADD CONSTRAINT "Activity_discardReason_valid"
  CHECK ("discardReason" IS NULL OR "discardReason" IN ('PRICE', 'TIMING', 'NO_RESPONSE', 'NO_FIT', 'OTHER'));
