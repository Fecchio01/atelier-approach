-- Password recovery by e-mail. Adds only: nothing that exists changes.
ALTER TABLE "atelier"."MemberProfile" ADD COLUMN "passwordStamp" TEXT;

CREATE TABLE "atelier"."PasswordReset" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "memberId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("memberId"),
  CONSTRAINT "PasswordReset_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "atelier"."MemberProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "atelier"."PasswordReset"("tokenHash");

ALTER TABLE "atelier"."PasswordReset" ENABLE ROW LEVEL SECURITY;
-- A used link is erased.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "atelier"."PasswordReset" TO atelier_app;
CREATE POLICY "PasswordReset_app_access" ON "atelier"."PasswordReset" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
