import { currentOrganizationId } from '@/lib/tenant';
import { randomUUID } from 'node:crypto';
import type { DailyReport as PrismaDailyReport, Prisma } from '@prisma/client';

import { prisma } from './db';
import { table } from './db-schema';
import { getLocalDayWindow } from './goal-periods';
import { buildDailyReportSnapshot, type DailyReportSnapshot } from './reports';

export type DailyReportRecord = Omit<PrismaDailyReport, 'snapshot'> & { snapshot: DailyReportSnapshot };
export type DailyReportArchiveItem = Pick<PrismaDailyReport, 'id' | 'dayStart'> & { approaches: number };

function toDailyReportRecord(report: PrismaDailyReport): DailyReportRecord {
  return { ...report, snapshot: report.snapshot as unknown as DailyReportSnapshot };
}

export async function closeCurrentDailyReport(
  closedById: string,
  reference = new Date()
): Promise<{ report: DailyReportRecord; created: boolean }> {
  return closeDailyReportForDate(reference, closedById, reference);
}

export async function closeDailyReportForDate(
  dayReference: Date,
  closedById: string,
  closedAt = new Date()
): Promise<{ report: DailyReportRecord; created: boolean }> {
  const { start: dayStart, end: dayEnd } = getLocalDayWindow(dayReference);
  const existing = await prisma.dailyReport.findUnique({ where: { organizationId_dayStart: { organizationId: await currentOrganizationId(), dayStart } } });
  if (existing) return { report: toDailyReportRecord(existing), created: false };

  const snapshot = await buildDailyReportSnapshot({ from: dayStart, to: dayEnd, closedAt: closedAt < dayEnd ? dayEnd : closedAt });
  const insertion = await prisma.dailyReport.createMany({
    data: [{
      id: randomUUID(),
      dayStart,
      dayEnd,
      closedAt,
      closedById,
      snapshot: snapshot as unknown as Prisma.InputJsonValue
    }],
    skipDuplicates: true
  });
  const saved = await prisma.dailyReport.findUnique({ where: { organizationId_dayStart: { organizationId: await currentOrganizationId(), dayStart } } });
  if (!saved) throw new Error('O relatório diário não foi persistido.');

  return { report: toDailyReportRecord(saved), created: insertion.count === 1 };
}

export async function getDailyReportForDate(date: Date): Promise<DailyReportRecord | null> {
  const { start: dayStart } = getLocalDayWindow(date);
  const report = await prisma.dailyReport.findUnique({ where: { organizationId_dayStart: { organizationId: await currentOrganizationId(), dayStart } } });
  return report ? toDailyReportRecord(report) : null;
}

export async function reopenCurrentDailyReport(reference = new Date()): Promise<boolean> {
  const { start: dayStart } = getLocalDayWindow(reference);
  const result = await prisma.dailyReport.deleteMany({ where: { dayStart } });
  return result.count > 0;
}

export async function listRecentDailyReports(limit = 30): Promise<DailyReportArchiveItem[]> {
  const take = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 90) : 30;
  const organizationId = await currentOrganizationId();
  return prisma.$queryRaw<DailyReportArchiveItem[]>`
    SELECT "id", "dayStart",
      COALESCE(("snapshot" #>> '{summary,approaches}')::integer, 0) AS "approaches"
    FROM ${table('DailyReport')}
    WHERE "organizationId" = ${organizationId}
    ORDER BY "dayStart" DESC
    LIMIT ${take}
  `;
}
