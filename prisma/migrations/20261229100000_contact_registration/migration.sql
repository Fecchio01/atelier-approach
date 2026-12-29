-- What one "Como foi?" answer changed, so it can be undone exactly once.
CREATE TABLE "atelier"."ContactRegistration" (
  "id" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "undoneAt" TIMESTAMP(3),
  "nextAt" TIMESTAMP(3),
  "snapshot" JSONB NOT NULL,
  CONSTRAINT "ContactRegistration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContactRegistration_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "atelier"."Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ContactRegistration_leadId_idx" ON "atelier"."ContactRegistration"("leadId");

ALTER TABLE "atelier"."ContactRegistration" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON TABLE "atelier"."ContactRegistration" TO atelier_app;
CREATE POLICY "ContactRegistration_app_access" ON "atelier"."ContactRegistration" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
-- Undoing an answer takes back the history lines it wrote.
GRANT DELETE ON TABLE "atelier"."Activity", "atelier"."StageHistory" TO atelier_app;
