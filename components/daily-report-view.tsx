import { activityLabels, channelLabels, memberLabel, plural } from '@/lib/labels';
import { formatReportNote } from '@/lib/report-notes';
import Link from 'next/link';

import { conversionAbove100, formatMoney } from '@/lib/goal-format';
import { buttonClass, Card, PageHeading } from './ui';
import { Panel, Stat } from './report-parts';
import { DailyCloseControl } from './daily-close-control';
import { ReportPdfDownload } from './report-pdf-download';
import { ReportPeriodNavigation } from './report-period-navigation';
import type { DailyReportArchiveItem, DailyReportRecord } from '@/lib/daily-reports';
import { formatPercent } from '@/lib/dashboard-charts';
import { ReportsMotionSurface } from './reports-motion-surface';

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'long' });
const timeFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
function localDateParam(value: Date) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function DailyReportView({
  date,
  report,
  recent,
  todayReport,
  todayHref,
  canReopen = false
}: {
  date: string;
  report: DailyReportRecord | null;
  recent: DailyReportArchiveItem[];
  todayReport: boolean;
  todayHref: string;
  canReopen?: boolean;
}) {
  const selectedDate = new Date(`${date}T12:00:00.000Z`);
  const summary = report?.snapshot.summary;
  return <ReportsMotionSurface testId="reports-page-canvas" className="mx-auto max-w-5xl space-y-4 p-page pt-6 md:pt-10">
    <PageHeading eyebrow="Relatórios comerciais" title="Relatório diário" description={`Retrato da equipe em ${dateFormatter.format(selectedDate)}. Cada fechamento preserva os dados existentes naquele instante.`}
      action={<div className="flex flex-wrap items-center gap-2">
        {report ? <ReportPdfDownload href={`/api/reports?format=pdf&period=day&date=${date}`} /> : null}
        <Link href="/painel" className={buttonClass('quiet')}>Ir para o Painel</Link>
      </div>} />

    <ReportPeriodNavigation activePeriod="day" date={date} />

    <DailyCloseControl initiallyClosed={todayReport} reportHref={todayHref} canReopen={canReopen} />

    {report ? <>
      <p className="text-body text-ink-3">Fechado em <strong className="font-semibold text-ink">{timeFormatter.format(report.closedAt)}</strong></p>
      {report.snapshot.imports && <p className="text-caption text-ink-3">Este retrato inclui {plural(report.snapshot.imports.batchCount, 'lote', 'lotes')} de resultados importados que já existiam no momento do fechamento. Os totais não são atribuídos a membros ou canais.</p>}
      <Panel id="daily-summary-title" title="Resumo do dia">
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
          <Stat label="Abordagens" value={summary!.approaches} />
          <Stat label="Interesses" value={summary!.interests} />
          <Stat label="Reuniões" value={summary!.meetings} />
          <Stat label="Propostas enviadas" value={summary!.proposalsSent} />
          <Stat label="Vendas" value={summary!.sales} />
          <Stat label="Receita vendida" value={formatMoney(summary!.revenue)} />
          <Stat label="Mensalidade (MRR)" value={formatMoney(summary!.mrr)} />
          <Stat label="Retornos concluídos" value={summary!.followUpsCompleted} />
          <Stat label="Conversão" value={formatPercent(summary!.conversionRate)} detail={summary!.conversionRate > 100 ? conversionAbove100 : undefined} />
        </dl>
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel id="daily-channels-title" title="Atividades por canal">
          <ul className="mt-2 divide-y divide-line">
            {summary!.channels.length ? summary!.channels.map((channel) => <li key={channel.channel} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5">
              <span className="text-body text-ink">{channelLabels[channel.channel]}</span><span className="text-body text-ink-3">{plural(channel.approaches, 'abordagem', 'abordagens')} · {plural(channel.wins, 'ganho', 'ganhos')}</span>
            </li>) : <li className="py-2.5 text-body text-ink-3">Nenhuma abordagem por canal registrada.</li>}
          </ul>
        </Panel>
        <Panel id="daily-team-title" title="Desempenho da equipe">
          <ul className="mt-2 divide-y divide-line">
            {summary!.members.length ? summary!.members.map((member) => <li key={member.memberId} className="py-2.5">
              <p className="text-body text-ink [overflow-wrap:anywhere]">{memberLabel(member.memberId, member.memberName)}</p>
              <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{member.approaches} abord. · {plural(member.interests, 'interesse', 'interesses')} · {formatMoney(member.revenue)}</p>
            </li>) : <li className="py-2.5 text-body text-ink-3">Nenhuma atividade registrada por membro.</li>}
          </ul>
        </Panel>
      </div>

      <Panel id="daily-actions-title" title="Ações do dia">
        <ol className="mt-2 divide-y divide-line">
          {report.snapshot.actions.length ? report.snapshot.actions.map((action) => <li key={action.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:gap-5">
            <time dateTime={action.occurredAt} className="shrink-0 text-caption tabular-nums text-ink-3">{timeFormatter.format(new Date(action.occurredAt))}</time>
            <div className="min-w-0">
              <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{activityLabels[action.type]} · {action.leadName}</p>
              <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{[action.actorId ? memberLabel(action.actorId, action.actorName) : action.actorName, action.channel ? channelLabels[action.channel] : null].filter(Boolean).join(' · ') || 'Responsável não identificado'}</p>
              {action.note ? <p className="mt-1 text-body text-ink-2 [overflow-wrap:anywhere]">{formatReportNote(action.note)}</p> : null}
            </div>
          </li>) : <li className="py-2.5 text-body text-ink-3">Nenhuma atividade registrada antes do fechamento.</li>}
        </ol>
      </Panel>
    </> : <Card className="p-4 md:p-5"><p role="status" className="text-body text-ink-3">Este dia ainda não foi fechado. Nenhum relatório diário salvo para esta data.</p></Card>}

    <Panel id="recent-daily-reports-title" title="Fechamentos recentes">
      <ul className="mt-2 grid gap-x-4 sm:grid-cols-2">
        {recent.length ? recent.map((item) => {
          const itemDate = localDateParam(item.dayStart);
          return <li key={item.id} className="border-b border-line"><Link href={`/relatorios?period=day&date=${itemDate}`} aria-current={itemDate === date ? 'page' : undefined} className="flex min-h-tap flex-wrap items-center justify-between gap-x-3 rounded-control px-2 py-2 hover:bg-surface-2 aria-[current=page]:bg-surface-3">
            <span className="text-body font-semibold text-ink">{dateFormatter.format(item.dayStart)}</span><span className="text-caption text-ink-3">{plural(item.approaches, 'abordagem', 'abordagens')}</span>
          </Link></li>;
        }) : <li className="py-2 text-body text-ink-3">Nenhum dia fechado ainda.</li>}
      </ul>
    </Panel>
  </ReportsMotionSurface>;
}
