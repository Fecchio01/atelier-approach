-- Step 2 of 2: run only after the new version is online. Removes the single-company uniqueness.
DROP INDEX IF EXISTS "atelier"."Lead_osmId_key";
DROP INDEX IF EXISTS "atelier"."DailyReport_dayStart_key";
DROP INDEX IF EXISTS "atelier"."Goal_ownerId_periodKind_periodStart_key";
DROP INDEX IF EXISTS "atelier"."MetricImportBatch_ownerId_contentHash_periodStart_periodEnd_key";
DROP INDEX IF EXISTS "atelier"."ResearchCampaign_idempotencyKey_key";
DROP INDEX IF EXISTS "atelier"."ProspectCandidate_source_externalId_key";
DROP INDEX IF EXISTS "atelier"."ContactSuppression_channel_normalizedContact_key";
