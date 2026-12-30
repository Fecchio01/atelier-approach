import { redirect } from 'next/navigation';

import { CompanyForm } from '@/components/company-form';
import { ExportMenu } from '@/components/export-menu';
import { BarList, Panel, Stat } from '@/components/report-parts';
import { ReportsMotionSurface } from '@/components/reports-motion-surface';
import { RevenueForecast } from '@/components/revenue-forecast';
import { Card, PageHeading } from '@/components/ui';
import { getCurrentUser } from '@/lib/auth';
import { getCompanyFormValues } from '@/lib/company-values';
import { loadFinance, type FinanceCycle } from '@/lib/finance';
import { loadForecast } from '@/lib/forecast-data';
import { formatMoney } from '@/lib/goal-format';
import { plural } from '@/lib/labels';
import { canManage } from '@/lib/roles';
import type { Sale } from '@/lib/sales';

export const dynamic = 'force-dynamic';

const shortDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
const fullDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
const cycleLabel = ({ start, end }: FinanceCycle) => `${shortDay.format(start)} a ${fullDay.format(new Date(end.getTime() - 1))}`;
const listed = 12;

export default async function FinancePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [{ cycles, latest, allMrr }, forecast, company] = await Promise.all([
    loadFinance(new Date()),
    loadForecast(),
    canManage(user) ? getCompanyFormValues() : null
  ]);
  const current = cycles.at(-1)!;
  const largest = Math.max(...cycles.map((cycle) => cycle.sales), 1);
  const withoutSales = cycles.every((cycle) => cycle.sales === 0 && cycle.count === 0);

  return <ReportsMotionSurface testId="finance-page-canvas" className="mx-auto max-w-5xl space-y-4 p-page pt-6 md:pt-10">
    <PageHeading eyebrow="Visão financeira" title="Faturamento registrado" description="Vendas e mensalidades informadas ao fechar negócios. São contratos registrados, não recebimentos nem fluxo de caixa." action={<ExportMenu kind="sales" label="Mais ações do financeiro" />} />

    <Card className="@container p-4 md:p-5">
      <p className="text-caption text-ink-3">Ciclo atual: {cycleLabel(current)}</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-4">
        <Stat large className="col-span-2 @md:col-span-1" label="Vendas no ciclo" value={formatMoney(current.sales)} detail={plural(current.count, 'negócio fechado', 'negócios fechados')} />
        <Stat large className="col-span-2 @md:col-span-1" label="Mensalidade (MRR) vendida no ciclo" value={formatMoney(current.mrr)} detail="Receita mensal dos negócios deste ciclo" />
        <Stat className="col-span-2 border-t border-line pt-3 @md:col-span-1" label="Mensalidade (MRR) em negócios ganhos" value={formatMoney(allMrr)} detail="Todas as vendas registradas, sem as estornadas" />
        <Stat className="col-span-2 border-t border-line pt-3 @md:col-span-1" label="Ticket médio do ciclo" value={formatMoney(current.count ? Math.round(current.sales / current.count * 100) / 100 : 0)} detail="Valor de venda ÷ negócios fechados" />
      </dl>
      {(current.imported.count > 0 || current.imported.sales > 0 || current.imported.mrr > 0) && <p className="mt-3 border-t border-line pt-3 text-caption text-ink-3">Este ciclo inclui resultados importados: {plural(current.imported.count, 'venda', 'vendas')}, {formatMoney(current.imported.sales)} em vendas e {formatMoney(current.imported.mrr)} de MRR, sem empresa identificada.</p>}
    </Card>

    <div className="grid items-start gap-4 lg:grid-cols-2">
      <RevenueForecast forecast={forecast} />
      <Panel id="finance-chart-title" title="Vendas por ciclo" description="Os últimos seis ciclos mensais.">
        <div className="mt-4">
          {withoutSales ? <p className="text-body text-ink-3">Nenhuma venda nos últimos seis ciclos.</p> : <BarList label="Vendas por ciclo" rows={cycles.map((cycle) => ({
            key: cycle.start.toISOString(),
            name: <>{cycleLabel(cycle)}{cycle === current ? <strong className="ml-1 font-semibold text-ink">(atual)</strong> : null}</>,
            value: formatMoney(cycle.sales),
            ratio: cycle.sales / largest,
            detail: cycle.count || cycle.mrr ? `${plural(cycle.count, 'negócio', 'negócios')} · mensalidade ${formatMoney(cycle.mrr)}` : undefined
          }))} />}
        </div>
      </Panel>
    </div>

    <Panel id="finance-sales-title" title="Negócios fechados neste ciclo" description="Valores registrados no fechamento, dentro do funil.">
      {latest.length ? <>
        <ul className="mt-2 divide-y divide-line">{latest.slice(0, listed).map((sale) => <SaleRow key={sale.id} sale={sale} />)}</ul>
        {latest.length > listed && <details className="border-t border-line">
          <summary className="flex min-h-tap cursor-pointer items-center text-body font-semibold text-brand-ink">Ver os outros {latest.length - listed} negócios</summary>
          <ul className="divide-y divide-line">{latest.slice(listed).map((sale) => <SaleRow key={sale.id} sale={sale} />)}</ul>
        </details>}
      </> : <p className="mt-3 text-body text-ink-3">Ainda não há vendas registradas neste ciclo.</p>}
    </Panel>

    {company && <CompanyForm values={company} onlyNumbers />}

    <p className="text-caption text-ink-3">Entram as vendas registradas no funil e os resultados importados. Recebimentos, inadimplência, impostos e custos não são calculados pelo sistema.</p>
  </ReportsMotionSurface>;
}

function SaleRow({ sale }: { sale: Sale }) {
  return <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
    <div className="min-w-0 flex-1 basis-48">
      <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{sale.name?.trim() || 'Empresa sem nome'}</p>
      <p className="text-caption text-ink-3">{fullDay.format(sale.occurredAt)}</p>
    </div>
    <p className="min-w-0 text-body tabular-nums text-ink [overflow-wrap:anywhere]">{formatMoney(sale.saleValue)} <span className="text-caption text-ink-3">Mensalidade {formatMoney(sale.mrr)}</span></p>
  </li>;
}
