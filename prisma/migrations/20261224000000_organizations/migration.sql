-- Separate companies. Every existing row belongs to Arvello, so nothing changes for them.
-- Step 1 of 2: only additions, safe to run while the previous version is still online.
CREATE TYPE "atelier"."MemberRole" AS ENUM ('OWNER', 'MANAGER', 'SELLER');

CREATE TABLE "atelier"."Organization" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "inviteToken" TEXT NOT NULL,
  "niche" TEXT,
  "offering" TEXT,
  "audience" TEXT,
  "cities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "startingCapital" DECIMAL(14,2),
  "monthlyProfit" DECIMAL(14,2),
  "prospectsPerDay" INTEGER NOT NULL DEFAULT 10,
  "existingClients" INTEGER,
  "onboardedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Organization_inviteToken_key" ON "atelier"."Organization"("inviteToken");

INSERT INTO "atelier"."Organization" ("id", "name", "inviteToken", "onboardedAt")
VALUES ('arvello', 'Arvello', replace(gen_random_uuid()::text, '-', ''), CURRENT_TIMESTAMP);

ALTER TABLE "atelier"."Organization" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "atelier"."Organization" TO atelier_app;
GRANT USAGE ON TYPE "atelier"."MemberRole" TO atelier_app;
CREATE POLICY "Organization_app_access" ON "atelier"."Organization" FOR ALL TO atelier_app USING (true) WITH CHECK (true);

ALTER TABLE "atelier"."Lead" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."ServiceCatalogItem" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."DailyReport" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."Goal" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."MetricImportBatch" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."MemberProfile" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."ResearchCampaign" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."ProspectCandidate" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."ContactSuppression" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello';
ALTER TABLE "atelier"."MemberProfile" ADD COLUMN "role" "atelier"."MemberRole" NOT NULL DEFAULT 'OWNER', ADD COLUMN "removedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Lead_organizationId_osmId_key" ON "atelier"."Lead"("organizationId", "osmId");
CREATE UNIQUE INDEX "DailyReport_organizationId_dayStart_key" ON "atelier"."DailyReport"("organizationId", "dayStart");
CREATE UNIQUE INDEX "Goal_organizationId_ownerId_periodKind_periodStart_key" ON "atelier"."Goal"("organizationId", "ownerId", "periodKind", "periodStart");
CREATE UNIQUE INDEX "MetricImportBatch_organizationId_ownerId_contentHash_period_key" ON "atelier"."MetricImportBatch"("organizationId", "ownerId", "contentHash", "periodStart", "periodEnd");
CREATE UNIQUE INDEX "ResearchCampaign_organizationId_idempotencyKey_key" ON "atelier"."ResearchCampaign"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX "ProspectCandidate_organizationId_source_externalId_key" ON "atelier"."ProspectCandidate"("organizationId", "source", "externalId");
CREATE UNIQUE INDEX "ContactSuppression_organizationId_channel_normalizedContact_key" ON "atelier"."ContactSuppression"("organizationId", "channel", "normalizedContact");
