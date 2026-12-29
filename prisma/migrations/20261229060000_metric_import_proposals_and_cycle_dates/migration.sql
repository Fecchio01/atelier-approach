-- Accept "proposals sent" as an imported result. The check only gets wider; existing rows stay valid.
ALTER TABLE "atelier"."MetricImportRow"
  DROP CONSTRAINT "MetricImportRow_metric_reference_valid",
  ADD CONSTRAINT "MetricImportRow_metric_reference_valid" CHECK (
    ("metricKey" IS NOT NULL AND "customGoalId" IS NULL AND "metricKey" IN (
      'approaches', 'interests', 'meetings', 'proposalsSent', 'sales', 'revenue', 'mrr', 'followUpsCompleted', 'conversionRate'
    )) OR ("metricKey" IS NULL AND "customGoalId" IS NOT NULL)
  );

-- Imported values stay immutable; a batch only follows the dates of its cycle.
GRANT UPDATE ("periodStart", "periodEnd") ON TABLE "atelier"."MetricImportBatch" TO atelier_app;
