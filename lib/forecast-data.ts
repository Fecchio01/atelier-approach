import { prisma } from './db';
import { table } from './db-schema';
import { buildForecast, type Forecast } from './forecast';
import { currentOrganizationId } from './tenant';

const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100);

/**
 * Both sums are made by the database, so no history is loaded. Raw queries are not limited to the
 * company on their own: each one must filter by it.
 */
export async function loadForecast(): Promise<Forecast> {
  const organizationId = await currentOrganizationId();
  const [open, history] = await Promise.all([
    // The current version of the latest proposal of each company still open. A version's total holds
    // the first month of the monthly services, which is shown apart here.
    prisma.$queryRaw<{ stage: string; proposals: number; oneTime: unknown; monthly: unknown }[]>`
      SELECT current."stage", COUNT(*)::int AS "proposals",
        SUM(version."saleValue" - version."mrr") AS "oneTime", SUM(version."mrr") AS "monthly"
      FROM (
        SELECT DISTINCT ON (proposal."leadId") proposal."id", proposal."currentVersion", lead."stage"::text AS "stage"
        FROM ${table('Proposal')} proposal
        JOIN ${table('Lead')} lead ON lead."id" = proposal."leadId"
        WHERE lead."organizationId" = ${organizationId}
          AND lead."stage"::text NOT IN ('WON', 'DISCARDED') AND lead."discardedAt" IS NULL
        ORDER BY proposal."leadId", proposal."updatedAt" DESC, proposal."id"
      ) current
      JOIN ${table('ProposalVersion')} version ON version."proposalId" = current."id" AND version."version" = current."currentVersion"
      WHERE version."status"::text NOT IN ('REJECTED', 'EXPIRED')
      GROUP BY current."stage"`,
    // Companies that already ended (won or discarded today), once per stage they went through.
    prisma.$queryRaw<{ stage: string; decided: number; won: number }[]>`
      SELECT passed."stage", COUNT(*)::int AS "decided", COUNT(*) FILTER (WHERE passed."won")::int AS "won"
      FROM (
        SELECT DISTINCT lead."id", lead."stage"::text = 'WON' AS "won",
          CASE side."stage" WHEN 'NEW' THEN 'CONTACTED' WHEN 'INTEREST' THEN 'IN_CONVERSATION' ELSE side."stage" END AS "stage"
        FROM ${table('Lead')} lead
        JOIN ${table('StageHistory')} history ON history."leadId" = lead."id"
        CROSS JOIN LATERAL (VALUES (history."fromStage"::text), (history."toStage"::text)) AS side("stage")
        WHERE lead."organizationId" = ${organizationId} AND lead."stage"::text IN ('WON', 'DISCARDED') AND side."stage" IS NOT NULL
      ) passed
      GROUP BY passed."stage"`
  ]);
  return buildForecast(open.map((row) => ({ stage: row.stage, proposals: row.proposals, oneTimeCents: cents(row.oneTime), monthlyCents: cents(row.monthly) })), history);
}
