-- Undoing a move of the funnel removes what that move wrote a moment before.
GRANT DELETE ON TABLE "atelier"."StageHistory", "atelier"."Activity", "atelier"."FollowUp" TO atelier_app;
-- These tables were granted by hand in production: where row security is on there, deleting needs a policy too.
CREATE POLICY "StageHistory_app_delete" ON "atelier"."StageHistory" FOR DELETE TO atelier_app USING (true);
CREATE POLICY "Activity_app_delete" ON "atelier"."Activity" FOR DELETE TO atelier_app USING (true);
CREATE POLICY "FollowUp_app_delete" ON "atelier"."FollowUp" FOR DELETE TO atelier_app USING (true);

-- The history stays append-only: the app may only remove what it wrote minutes ago. Emptying the trash
-- still works, because deleting a company cascades as the owner of the tables.
CREATE FUNCTION "atelier"."keep_older_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'atelier_app' AND OLD."createdAt" < (now() AT TIME ZONE 'utc') - interval '15 minutes' THEN
    RAISE EXCEPTION 'History older than 15 minutes cannot be deleted.';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "StageHistory_keep_older" BEFORE DELETE ON "atelier"."StageHistory" FOR EACH ROW EXECUTE FUNCTION "atelier"."keep_older_history"();
CREATE TRIGGER "Activity_keep_older" BEFORE DELETE ON "atelier"."Activity" FOR EACH ROW EXECUTE FUNCTION "atelier"."keep_older_history"();
CREATE TRIGGER "FollowUp_keep_older" BEFORE DELETE ON "atelier"."FollowUp" FOR EACH ROW EXECUTE FUNCTION "atelier"."keep_older_history"();
