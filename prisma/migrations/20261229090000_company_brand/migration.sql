-- Colours and logo of each company. Empty means the default Arvello Approach brand, so existing
-- companies change nothing. The table already has its policy and grants.
ALTER TABLE "atelier"."Organization"
  ADD COLUMN "brandPrimary" TEXT,
  ADD COLUMN "brandSecondary" TEXT,
  ADD COLUMN "logo" TEXT,
  ADD COLUMN "logoTone" TEXT,
  ADD CONSTRAINT "Organization_brandPrimary_hex" CHECK ("brandPrimary" ~ '^#[0-9a-f]{6}$'),
  ADD CONSTRAINT "Organization_brandSecondary_hex" CHECK ("brandSecondary" ~ '^#[0-9a-f]{6}$');
