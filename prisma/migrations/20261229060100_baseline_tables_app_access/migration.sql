-- The first tables were granted by hand in production, so a database built from the migrations
-- alone could not serve the application. Each table gets only what the code does with it.
GRANT USAGE ON SCHEMA "atelier" TO atelier_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "atelier"."Lead" TO atelier_app;
GRANT SELECT, INSERT, UPDATE ON TABLE "atelier"."Activity", "atelier"."SaleEvent", "atelier"."FollowUp",
  "atelier"."Goal", "atelier"."MemberProfile", "atelier"."MemberCredential" TO atelier_app;
GRANT SELECT, INSERT ON TABLE "atelier"."StageHistory" TO atelier_app;
