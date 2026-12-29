-- Undoing a move of the funnel removes what that move wrote a moment before.
GRANT DELETE ON TABLE "atelier"."StageHistory", "atelier"."Activity", "atelier"."FollowUp" TO atelier_app;
-- These tables were granted by hand in production: where row security is on there, deleting needs a policy too.
CREATE POLICY "StageHistory_app_delete" ON "atelier"."StageHistory" FOR DELETE TO atelier_app USING (true);
CREATE POLICY "Activity_app_delete" ON "atelier"."Activity" FOR DELETE TO atelier_app USING (true);
CREATE POLICY "FollowUp_app_delete" ON "atelier"."FollowUp" FOR DELETE TO atelier_app USING (true);
