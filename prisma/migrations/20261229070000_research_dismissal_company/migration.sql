-- A dismissal belongs to the company of who made it, and keeps what identifies the same company
-- when another source lists it. The table already has its policy and grants.
ALTER TABLE "atelier"."ResearchDismissal"
  ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  ADD COLUMN "name" TEXT,
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "address" TEXT;

UPDATE "atelier"."ResearchDismissal" AS dismissal
SET "organizationId" = member."organizationId"
FROM "atelier"."MemberProfile" AS member
WHERE member."id" = dismissal."ownerId" AND member."organizationId" <> dismissal."organizationId";

CREATE INDEX "ResearchDismissal_organizationId_idx" ON "atelier"."ResearchDismissal"("organizationId");
