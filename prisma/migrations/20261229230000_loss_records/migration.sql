-- Losses by reason have to outlive a company erased for good. Adds only: nothing that exists changes,
-- and no rows are written. No name, contact or note is kept.
CREATE TABLE "atelier"."LossRecord" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "id" TEXT NOT NULL,
  "leadKey" TEXT NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL,
  "recoveredAt" TIMESTAMP(3),
  CONSTRAINT "LossRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LossRecord_organizationId_createdAt_idx" ON "atelier"."LossRecord"("organizationId", "createdAt");

ALTER TABLE "atelier"."LossRecord" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON TABLE "atelier"."LossRecord" TO atelier_app;
CREATE POLICY "LossRecord_app_access" ON "atelier"."LossRecord" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
