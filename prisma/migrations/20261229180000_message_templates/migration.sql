-- Ready messages by niche. Adds only: nothing that exists changes, and no rows are written.
CREATE TABLE "atelier"."MessageTemplate" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "id" TEXT NOT NULL,
  "starterKey" TEXT,
  "title" TEXT NOT NULL,
  "niche" TEXT NOT NULL DEFAULT '',
  "body" TEXT NOT NULL,
  "archivedAt" TIMESTAMP(3),
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MessageTemplate_organizationId_starterKey_key" ON "atelier"."MessageTemplate"("organizationId", "starterKey");

ALTER TABLE "atelier"."MessageTemplate" ENABLE ROW LEVEL SECURITY;
-- Messages are archived, never erased.
GRANT SELECT, INSERT, UPDATE ON TABLE "atelier"."MessageTemplate" TO atelier_app;
CREATE POLICY "MessageTemplate_app_access" ON "atelier"."MessageTemplate" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
