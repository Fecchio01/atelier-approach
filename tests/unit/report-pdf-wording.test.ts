import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../lib/auth', () => ({ getCurrentUser: vi.fn().mockResolvedValue({ id: 'ana', name: 'Ana' }) }));

import { GET } from '../../app/api/reports/route';
import { prisma } from '../../lib/db';
import { getGoalPeriodWindow } from '../../lib/goal-periods';

async function pdfText(response: Response) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await getDocument({ data: new Uint8Array(await response.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
  }
  return pages.join(' ').replace(/\s+/g, ' ');
}

describe('wording of the exported report', () => {
  beforeEach(async () => {
    await prisma.saleEvent.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.stageHistory.deleteMany();
    await prisma.followUp.deleteMany();
    await prisma.lead.deleteMany();
  });

  test('a sale from an earlier approach has no rate, plain channel names and singular counts', async () => {
    const window = getGoalPeriodWindow('WEEKLY', new Date(), 1);
    const soldAt = new Date(window.start.getTime() + 3_600_000);
    await prisma.lead.create({ data: {
      osmId: 'pdf-wording', name: 'Oficina', stage: 'WON', wonAt: soldAt, wonById: 'system:cadence',
      activities: { create: { actorId: 'system:cadence', type: 'CONTACT', channel: 'IN_PERSON', note: 'Visita.', createdAt: new Date(window.start.getTime() - 86_400_000) } },
      saleEvents: { create: { actorId: 'system:cadence', occurredAt: soldAt, saleValue: 100, mrr: 0 } }
    } });

    const query = new URLSearchParams({ format: 'pdf', period: 'week', from: window.start.toISOString(), to: window.end.toISOString() });
    const text = await pdfText(await GET(new Request(`http://localhost/api/reports?${query}`)));

    expect(text).toContain('Presencial: 0 abordagens, 1 ganho, sem taxa de conversão');
    expect(text).toContain('Automação: 0 abordagens, 0 interesses, 0 reuniões, 1 venda');
    expect(text).toContain('1 empresa ');
    expect(text).not.toMatch(/IN_PERSON|system:|\bWON\b|\(s\)|\(ões\)/);
  });

  test('the daily report says how many proposals were sent', async () => {
    await prisma.dailyReport.deleteMany();
    const dayStart = new Date('2026-03-04T03:00:00Z');
    await prisma.dailyReport.create({ data: {
      id: 'pdf-wording-day', dayStart, dayEnd: new Date('2026-03-05T03:00:00Z'), closedAt: new Date('2026-03-04T21:00:00Z'), closedById: 'ana',
      snapshot: { summary: { approaches: 2, interests: 0, meetings: 0, proposalsSent: 3, sales: 0, revenue: 0, mrr: 0, followUpsCompleted: 0, conversionRate: 0, channels: [], members: [] }, actions: [] }
    } });

    const text = await pdfText(await GET(new Request('http://localhost/api/reports?format=pdf&period=day&date=2026-03-04')));
    await prisma.dailyReport.deleteMany();

    expect(text).toContain('Propostas enviadas: 3');
  });
});
