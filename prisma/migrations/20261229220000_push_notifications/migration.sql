-- Notices on the phone (Web Push). Adds only: nothing that exists changes, and no rows are written.

-- One per account and device: the same browser serves every account it remembers.
CREATE TABLE "atelier"."PushSubscription" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "memberId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "passwordStamp" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("memberId", "deviceId"),
  CONSTRAINT "PushSubscription_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "atelier"."MemberProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PushSubscription_deviceId_idx" ON "atelier"."PushSubscription"("deviceId");
CREATE INDEX "PushSubscription_endpoint_idx" ON "atelier"."PushSubscription"("endpoint");

-- What each person asked to be told. No row means nothing.
CREATE TABLE "atelier"."NotificationPreference" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "memberId" TEXT NOT NULL,
  "followUp" BOOLEAN NOT NULL DEFAULT false,
  "morning" BOOLEAN NOT NULL DEFAULT false,
  "darwin" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("memberId"),
  CONSTRAINT "NotificationPreference_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "atelier"."MemberProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- What was already told. The primary key is what keeps a notice from going out twice.
CREATE TABLE "atelier"."NotificationDelivery" (
  "organizationId" TEXT NOT NULL DEFAULT 'arvello',
  "memberId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("memberId", "key"),
  CONSTRAINT "NotificationDelivery_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "atelier"."MemberProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "atelier"."PushSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "atelier"."NotificationPreference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "atelier"."NotificationDelivery" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "atelier"."PushSubscription" TO atelier_app;
GRANT SELECT, INSERT, UPDATE ON TABLE "atelier"."NotificationPreference" TO atelier_app;
GRANT SELECT, INSERT, DELETE ON TABLE "atelier"."NotificationDelivery" TO atelier_app;
CREATE POLICY "PushSubscription_app_access" ON "atelier"."PushSubscription" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
CREATE POLICY "NotificationPreference_app_access" ON "atelier"."NotificationPreference" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
CREATE POLICY "NotificationDelivery_app_access" ON "atelier"."NotificationDelivery" FOR ALL TO atelier_app USING (true) WITH CHECK (true);
