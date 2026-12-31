-- Two new tables, nothing existing changes.
CREATE TABLE "atelier"."AttemptLimit" (
  "key" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AttemptLimit_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "AttemptLimit_expiresAt_idx" ON "atelier"."AttemptLimit"("expiresAt");

CREATE TABLE "atelier"."PaidSearchUsage" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "day" TEXT NOT NULL,
  "bucket" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "PaidSearchUsage_pkey" PRIMARY KEY ("organizationId", "day", "bucket")
);

ALTER TABLE "atelier"."AttemptLimit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "atelier"."PaidSearchUsage" ENABLE ROW LEVEL SECURITY;
-- Expired attempts are erased; usage rows are only counted up.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "atelier"."AttemptLimit" TO atelier_app;
GRANT SELECT, INSERT, UPDATE ON TABLE "atelier"."PaidSearchUsage" TO atelier_app;
CREATE POLICY "AttemptLimit_app_access" ON "atelier"."AttemptLimit" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
CREATE POLICY "PaidSearchUsage_app_access" ON "atelier"."PaidSearchUsage" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
