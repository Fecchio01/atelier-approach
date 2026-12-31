-- What a proposal version showed on the day it was made. Adds only: versions saved before keep these
-- empty and open with the default brand. The tables' grants and policies cover the new columns.
ALTER TABLE "atelier"."ProposalVersion" ADD COLUMN "brand" JSONB, ADD COLUMN "deliveryTime" TEXT;
ALTER TABLE "atelier"."ProposalLineItem" ADD COLUMN "catalogPrice" DECIMAL(12,2);
