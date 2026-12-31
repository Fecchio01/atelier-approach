-- The public address of a proposal version, and the company's contact number shown on it.
-- Adds only: nothing that exists changes.
CREATE TABLE "atelier"."ProposalLink" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "id" TEXT NOT NULL,
  "versionId" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "sealedCode" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "disabledAt" TIMESTAMP(3),
  "firstOpenedAt" TIMESTAMP(3),
  "lastOpenedAt" TIMESTAMP(3),
  "openCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ProposalLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProposalLink_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "atelier"."ProposalVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ProposalLink_codeHash_key" ON "atelier"."ProposalLink"("codeHash");
CREATE INDEX "ProposalLink_versionId_createdAt_idx" ON "atelier"."ProposalLink"("versionId", "createdAt");

ALTER TABLE "atelier"."ProposalLink" ENABLE ROW LEVEL SECURITY;
-- Links are turned off, never erased; they leave with their version.
GRANT SELECT, INSERT, UPDATE ON TABLE "atelier"."ProposalLink" TO atelier_app;
CREATE POLICY "ProposalLink_app_access" ON "atelier"."ProposalLink" FOR ALL TO atelier_app USING (true) WITH CHECK (true);

ALTER TABLE "atelier"."Organization" ADD COLUMN "whatsapp" TEXT;
