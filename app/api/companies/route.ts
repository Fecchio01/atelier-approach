import { getCurrentUser } from '../../../lib/auth';
import { matchCompanies } from '../../../lib/company-search';
import { prisma } from '../../../lib/db';
import { displayCompanyName } from '../../../lib/display-name';
import { normalizeFunnelStage, stageLabels } from '../../../lib/funnel';

/** Companies of the person's own account, by name or phone, for the search window. */
export async function GET(request: Request) {
  if (!await getCurrentUser()) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  const query = (new URL(request.url).searchParams.get('q') ?? '').slice(0, 80);
  // Matched here rather than in SQL: accents and phone formats would need a database extension.
  const companies = await prisma.lead.findMany({ select: { id: true, name: true, phone: true, whatsapp: true, stage: true } });

  return Response.json({
    companies: matchCompanies(companies, query).map((company) => ({
      id: company.id,
      name: displayCompanyName(company.name),
      phone: company.phone,
      stage: company.stage === 'DISCARDED' ? 'Na lixeira' : stageLabels[normalizeFunnelStage(company.stage)]
    }))
  }, { headers: { 'Cache-Control': 'no-store' } });
}
