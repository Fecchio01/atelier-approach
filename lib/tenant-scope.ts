import { PRIMARY_ORGANIZATION_ID } from './tenant';

/** Tables with their own organizationId column. */
const OWNED = new Set(['Lead', 'ServiceCatalogItem', 'DailyReport', 'Goal', 'MetricImportBatch', 'MemberProfile', 'ResearchCampaign', 'ProspectCandidate', 'ContactSuppression', 'ResearchDismissal', 'PaidSearchUsage', 'ProposalLink', 'MessageTemplate', 'PasswordReset', 'PushSubscription', 'NotificationPreference', 'NotificationDelivery', 'LossRecord']);

/** Tables that belong to a company through a parent row. */
const THROUGH: Record<string, string[]> = {
  Activity: ['lead'], StageHistory: ['lead'], SaleEvent: ['lead'], CompanyAnalysis: ['lead'], MessagingMessage: ['lead'],
  Proposal: ['lead'], FollowUp: ['lead'], CrmTask: ['lead'], CadenceEnrollment: ['lead'], ContactRegistration: ['lead'], AgentRun: ['lead'], AgentAction: ['lead'],
  AgentOutbox: ['action', 'lead'], ProposalVersion: ['proposal', 'lead'], ProposalLineItem: ['proposalVersion', 'proposal', 'lead'],
  SaleLineItem: ['saleEvent', 'lead'], ResearchCampaignCandidate: ['campaign'], ResearchEvidence: ['candidate'],
  ProspectCandidateFeedback: ['candidate'], MetricImportRow: ['batch']
};

/** One settings row per company; the primary company keeps the original id. */
const SINGLETONS = new Set(['CrmSettings', 'AgentAutomationSettings', 'TeamGoalSettings']);

export function isScopedModel(model: string) {
  return OWNED.has(model) || SINGLETONS.has(model) || model in THROUGH;
}

type Args = Record<string, any>;

export function scopeArgs(model: string, operation: string, input: unknown, organizationId: string): Args {
  const args: Args = { ...(input as Args | undefined) };

  if (SINGLETONS.has(model)) {
    if (organizationId === PRIMARY_ORGANIZATION_ID) return args;
    if (args.where?.id === 'team') args.where = { ...args.where, id: organizationId };
    if (args.create) args.create = { ...args.create, id: organizationId };
    if (operation === 'create') args.data = { ...args.data, id: organizationId };
    return args;
  }

  if (OWNED.has(model)) {
    if (operation === 'create') args.data = { ...args.data, organizationId };
    else if (operation === 'createMany' || operation === 'createManyAndReturn') {
      args.data = [args.data].flat().map((row) => ({ ...row, organizationId }));
    } else {
      args.where = { ...args.where, organizationId };
      if (operation === 'upsert') args.create = { ...args.create, organizationId };
    }
    return args;
  }

  const path = THROUGH[model];
  if (path && !operation.startsWith('create')) {
    const filter = path.reduceRight<Args>((inner, relation) => ({ [relation]: inner }), { organizationId });
    args.where = { ...args.where, AND: [args.where?.AND ?? []].flat().concat(filter) };
  }
  return args;
}
