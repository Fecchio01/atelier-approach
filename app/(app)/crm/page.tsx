import { redirect } from 'next/navigation';
import { KanbanBoard, type CrmLead } from '@/components/kanban-board';
import { prisma } from '@/lib/db';
import { PageHeading } from '@/components/ui';
import { getFollowUpDelayDays } from '@/lib/commercial-settings';
import { getCrmBoardLeads } from '@/lib/crm-board';
import { processCrmLifecycleForPageRequest } from '@/lib/crm-lifecycle-page-request';
import { getCrmBoardVersion } from '@/lib/crm-board-version';
import { getCurrentUser } from '@/lib/auth';
import { canManage } from '@/lib/roles';
import { getCurrentOrganization } from '@/lib/organizations';

export default async function CrmPage({ searchParams }: { searchParams: Promise<{ lead?: string; proposta?: string; notice?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const { lead: focusedLeadId, proposta, notice } = await searchParams;
  await processCrmLifecycleForPageRequest();
  const [leads, services, followUpDelayDays, boardVersion, members] = await Promise.all([getCrmBoardLeads(),
  prisma.serviceCatalogItem.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
  getFollowUpDelayDays(), getCrmBoardVersion(),
  prisma.memberProfile.findMany({ where: { removedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } })]);
  const organization = await getCurrentOrganization();
  const teamMembers = !members.some(({ id }) => id === user.id)
    ? [...members, { id: user.id, name: user.name || user.email || 'Membro atual' }].sort((a, b) => a.name.localeCompare(b.name))
    : members;
  const serializedLeads: CrmLead[] = leads.map(({ proposals, crmTasks, ...lead }) => ({
    ...lead,
    nextAction: lead.nextAction ? { ...lead.nextAction, at: lead.nextAction.at.toISOString() } : null,
    cardValue: lead.cardValue ? { saleValue: lead.cardValue.saleValue?.toString() ?? null, mrr: lead.cardValue.mrr?.toString() ?? null, holdsMonthly: lead.cardValue.holdsMonthly } : null,
    saleValue: lead.saleValue?.toString() ?? null,
    mrr: lead.mrr?.toString() ?? null,
    wonAt: lead.wonAt?.toISOString() ?? null,
    stageEnteredAt: lead.stageEnteredAt.toISOString(),
    lastMeaningfulInteractionAt: lead.lastMeaningfulInteractionAt?.toISOString() ?? null,
    nextActionAt: lead.nextActionAt?.toISOString() ?? null,
    meetingAt: lead.meetingAt?.toISOString() ?? null,
    postFollowUpAt: lead.postFollowUpAt?.toISOString() ?? null,
    discardedAt: lead.discardedAt?.toISOString() ?? null,
    followUpOriginStage: lead.followUpOriginStage,
    activities: lead.activities.map((activity) => ({ ...activity, createdAt: activity.createdAt.toISOString() })),
    followUps: [],
    detailsLoaded: false
  }));

  return (
    <section className="mx-auto max-w-[1840px] space-y-5 p-page pt-6 md:pt-10">
      <PageHeading eyebrow={organization?.name ?? 'Empresa'} title="Funil" description="Arraste para mudar de etapa. Toque para abrir a ficha." />
      {notice === 'duplicate' ? <p role="alert" className="rounded-card bg-brand-soft px-4 py-3 text-body text-ink">Esta empresa já está no funil.</p> : null}
      <KanbanBoard leads={serializedLeads} focusedLeadId={focusedLeadId} focusedProposal={Boolean(proposta)} services={services.map(({ id, name, price, billingType }) => ({ id, name, price: price.toString(), billingType }))} followUpDelayDays={followUpDelayDays} boardVersion={boardVersion} members={teamMembers} currentMemberId={user.id} canDelete={canManage(user)} expectedClients={organization?.existingClients ?? 0} />
    </section>
  );
}
