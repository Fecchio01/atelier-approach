// The three spreadsheets. Each one reads through the same functions as its screen, so they match.
import { csv, date, money, phone, type Cell } from './csv';
import { getBusinessNicheLabel } from '../business-category';
import { getCrmExportLeads } from '../crm-board';
import { filterCrmBoardLeads, sortCrmBoardLeads, type CrmBoardFilter, type CrmBoardSort } from '../crm-board-view';
import { searchCrmLeads } from '../crm-search';
import { formatPercent } from '../dashboard-charts';
import { discardReasonText } from '../discard-reasons';
import { displayCompanyName } from '../display-name';
import { loadFinance } from '../finance';
import { auxiliaryFunnelStages, mainFunnelStages, normalizeFunnelStage, stageLabels } from '../funnel';
import { channelConversion, channelLabels, memberLabel, plural } from '../labels';
import { loadLosses } from '../loss-data';
import { getMemberProfiles } from '../member-profile';
import { conversionText, loadReportWindow, parsePeriodStart } from '../report-window';
import { buildReport } from '../reports';

export const companyLimit = 10_000;

export type ExportRequest =
  | { kind: 'companies'; view: 'funnel' | 'clients'; query: string; filter: CrmBoardFilter; sort: CrmBoardSort }
  | { kind: 'sales' }
  | { kind: 'report'; period: 'week' | 'month'; start: Date | null };

/** `empty` and `tooMany` are what the person is told when there is no file. */
export type Sheet = { filename: string; body: string } | { empty: true } | { tooMany: string };

const fileDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
const day = (value: Date) => fileDay.format(value).replaceAll('/', '-');
/** Periods end at the midnight that starts the next one. */
const lastInstant = (end: Date) => new Date(end.getTime() - 1);
const range = ({ start, end }: { start: Date; end: Date }) => `${day(start)} a ${day(lastInstant(end))}`;
const whole = (value: number) => new Intl.NumberFormat('pt-BR').format(value);

// The order of the columns on screen, then the two lists below them.
const stageOrder: string[] = [...mainFunnelStages, ...auxiliaryFunnelStages];

async function companies({ view, query, filter, sort }: Extract<ExportRequest, { kind: 'companies' }>, userId: string, userName: string, now: Date): Promise<Sheet> {
  const [all, members] = await Promise.all([getCrmExportLeads(), getMemberProfiles()]);
  const cards = all.map((lead) => ({ ...lead, saleValue: lead.saleValue?.toString() ?? null, cardValue: lead.cardValue ? { saleValue: lead.cardValue.saleValue?.toString() ?? null, mrr: lead.cardValue.mrr?.toString() ?? null } : null }));
  const chosen = view === 'clients'
    ? searchCrmLeads(cards.filter((lead) => lead.stage === 'WON'), query).sort((first, second) => (second.wonAt?.toISOString() ?? '').localeCompare(first.wonAt?.toISOString() ?? ''))
    : sortCrmBoardLeads(filterCrmBoardLeads(searchCrmLeads(cards, query), filter), sort)
      .sort((first, second) => stageOrder.indexOf(normalizeFunnelStage(first.stage)) - stageOrder.indexOf(normalizeFunnelStage(second.stage)));
  if (!chosen.length) return { empty: true };
  if (chosen.length > companyLimit) return { tooMany: `São ${whole(chosen.length)} empresas, e cada planilha leva no máximo ${whole(companyLimit)}. Use a busca ou o filtro do Funil e exporte em partes.` };

  const owners = new Map(members.map((member) => [member.id, member.name]));
  owners.set(userId, owners.get(userId) ?? userName);
  const owner = (id: string | null | undefined) => !id ? '' : owners.get(id) ?? (id === '__team__' ? 'Equipe' : 'Fora da equipe');
  // The card leaves out a value of zero; the client list writes it.
  const value = (amount: string | null | undefined) => money(view === 'clients' ? amount ?? 0 : Number(amount ?? 0) > 0 ? amount : null);

  const rows: Cell[][] = [['Empresa', 'Etapa', 'Telefone', 'WhatsApp', 'Instagram', 'Site', 'Endereço', 'Nicho', 'Próxima ação', 'Data da próxima ação', 'Responsável', 'Valor de venda', 'Mensalidade (MRR)', 'Na etapa desde', 'Cliente desde', 'Motivo da perda']];
  for (const lead of chosen) {
    const stage = normalizeFunnelStage(lead.stage);
    const amounts = view === 'clients' ? { saleValue: lead.saleValue, mrr: lead.mrr?.toString() ?? null } : lead.cardValue;
    rows.push([
      displayCompanyName(lead.name), stageLabels[stage], phone(lead.phone), phone(lead.whatsapp), lead.instagram, lead.website, lead.address,
      lead.category?.trim() ? getBusinessNicheLabel(lead.category) : null,
      lead.nextAction?.label, date(lead.nextAction?.at), owner(lead.nextAction?.ownerId),
      value(amounts?.saleValue), value(amounts?.mrr), date(lead.stageEnteredAt), date(lead.wonAt),
      stage === 'DISCARDED' && lead.discard ? discardReasonText(lead.discard) : null
    ]);
  }
  return { filename: `${view === 'clients' ? 'Clientes' : 'Empresas'} - ${day(now)}.csv`, body: csv(rows) };
}

async function sales(now: Date): Promise<Sheet> {
  const { cycles, latest } = await loadFinance(now);
  const cycle = cycles.at(-1)!;
  const { imported } = cycle;
  const hasImported = imported.count > 0 || imported.sales > 0 || imported.mrr > 0;
  if (!latest.length && !hasImported) return { empty: true };
  const rows: Cell[][] = [['Data', 'Empresa', 'Valor de venda', 'Mensalidade (MRR)']];
  for (const sale of latest) rows.push([date(sale.occurredAt), sale.name?.trim() || 'Empresa sem nome', money(sale.saleValue), money(sale.mrr)]);
  // Keeps the sum of the file equal to the total of the cycle on screen.
  if (hasImported) rows.push([null, `Resultados importados (${plural(imported.count, 'venda', 'vendas')}, sem empresa identificada)`, money(imported.sales), money(imported.mrr)]);
  return { filename: `Vendas - ${range(cycle)}.csv`, body: csv(rows) };
}

async function report({ period, start }: Extract<ExportRequest, { kind: 'report' }>, now: Date): Promise<Sheet> {
  const { selectedWindow } = await loadReportWindow(period === 'week' ? 'WEEKLY' : 'MONTHLY', start, now);
  const [data, losses, profiles] = await Promise.all([
    buildReport({ from: selectedWindow.start, to: selectedWindow.end }),
    loadLosses(selectedWindow.start, selectedWindow.end),
    getMemberProfiles()
  ]);
  const actuals = data.goalActuals;
  const happened = [actuals.approaches, actuals.interests, actuals.meetings, actuals.proposalsSent, actuals.sales, actuals.revenue, actuals.mrr, losses.total, data.imports.batchCount, data.channels.length, data.members.length];
  if (happened.every((value) => !value)) return { empty: true };

  const rows: Cell[][] = [
    ['Período', date(selectedWindow.start), date(lastInstant(selectedWindow.end))],
    [], ['Totais'],
    ['Indicador', 'Valor'],
    ['Receita vendida', money(data.revenue.sales)],
    ['Mensalidade (MRR)', money(data.revenue.mrr)],
    ['Abordagens', data.conversion.approaches],
    ['Interesses', actuals.interests],
    ['Reuniões', actuals.meetings],
    ['Propostas enviadas', actuals.proposalsSent],
    ['Ganhos', data.conversion.wins],
    ['Conversão', conversionText(data) ?? 'sem taxa'],
    ...(data.imports.batchCount ? [['Lotes de resultados importados incluídos', data.imports.batchCount]] : []),
    [], ['Motivos de perda'],
    ['Motivo', 'Empresas', 'Participação'],
    ...(losses.total ? losses.reasons.map((item) => [item.label, item.count, formatPercent(item.percent)]) : [['Nenhuma perda neste período.']]),
    ...(losses.otherNotes.length ? [[], ['Anotações de "Outro"'], ['Data', 'Empresa', 'Anotação'], ...losses.otherNotes.map((note) => [date(note.createdAt), note.company, note.note])] : []),
    [], ['Por canal'],
    ['Canal', 'Abordagens', 'Ganhos', 'Conversão'],
    ...data.channels.map((item) => [channelLabels[item.channel], item.approaches, item.wins, channelConversion(item)]),
    [], ['Por membro'],
    ['Membro', 'Abordagens', 'Interesses', 'Reuniões', 'Vendas', 'Receita'],
    ...data.members.map((item) => [memberLabel(item.memberId, profiles.find((profile) => profile.id === item.memberId)?.name), item.approaches, item.interests, item.meetings, item.wins, money(item.sales)])
  ];
  return { filename: `Relatório - ${range(selectedWindow)}.csv`, body: csv(rows) };
}

export async function buildSheet(request: ExportRequest, user: { id: string; name: string }, now = new Date()): Promise<Sheet> {
  if (request.kind === 'companies') return companies(request, user.id, user.name, now);
  return request.kind === 'sales' ? sales(now) : report(request, now);
}

export function parseExportRequest(body: unknown): ExportRequest | null {
  if (!body || typeof body !== 'object') return null;
  const input = body as Record<string, unknown>;
  const pick = <T extends string>(value: unknown, options: readonly T[]) => options.find((option) => option === value) ?? options[0];
  if (input.kind === 'sales') return { kind: 'sales' };
  if (input.kind === 'report') return { kind: 'report', period: pick(input.period, ['week', 'month']), start: typeof input.start === 'string' ? parsePeriodStart(input.start) : null };
  if (input.kind !== 'companies') return null;
  return {
    kind: 'companies',
    view: pick(input.view, ['funnel', 'clients']),
    query: typeof input.query === 'string' ? input.query.slice(0, 200) : '',
    filter: pick<CrmBoardFilter>(input.filter, ['all', 'with-next-action', 'without-next-action', 'has-contact', 'proposals-without-next-action']),
    sort: pick<CrmBoardSort>(input.sort, ['current', 'next-action', 'oldest-stage', 'sale-value', 'name'])
  };
}
