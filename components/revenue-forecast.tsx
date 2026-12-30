import { formatPercent } from '@/lib/dashboard-charts';
import { minimumOutcomes, type Forecast } from '@/lib/forecast';
import { normalizeFunnelStage, stageLabels } from '@/lib/funnel';
import { formatMoney } from '@/lib/goal-format';
import { plural } from '@/lib/labels';

import { Panel, Stat } from './report-parts';

const amount = (cents: number) => formatMoney(cents / 100);
const both = (oneTimeCents: number, monthlyCents: number) => `${amount(oneTimeCents)} de venda única · ${amount(monthlyCents)} por mês`;

export function RevenueForecast({ forecast }: { forecast: Forecast }) {
  const { open, expected, left, stages } = forecast;
  return <Panel id="forecast-title" title="Previsão de receita" description="O que as propostas abertas podem virar em venda. É uma estimativa, não uma promessa.">
    {open.proposals === 0 ? <p className="mt-3 text-body text-ink-3">Nenhuma proposta aberta. Quando houver, o valor aparece aqui.</p> : <div className="@container mt-4 space-y-4">
      {expected ? <dl className="grid gap-4 @md:grid-cols-2">
        <Stat large label="Estimativa · venda única" value={amount(expected.oneTimeCents)} />
        <Stat large label="Estimativa · mensal" value={amount(expected.monthlyCents)} detail="Por mês" />
      </dl> : <p className="text-body text-ink-2">Ainda não dá para estimar: cada etapa precisa de pelo menos {minimumOutcomes} empresas encerradas (ganhas ou descartadas) no histórico.</p>}

      <dl className="grid gap-4 border-t border-line pt-4 @md:grid-cols-2">
        <Stat label="Em aberto · venda única" value={amount(open.oneTimeCents)} detail={plural(open.proposals, 'proposta aberta', 'propostas abertas')} />
        <Stat label="Em aberto · mensal" value={amount(open.monthlyCents)} detail="Por mês" />
      </dl>

      {expected && left.proposals > 0 && <p className="text-caption text-ink-2">Fora da estimativa, por pouco histórico: {plural(left.proposals, 'proposta', 'propostas')}, com {both(left.oneTimeCents, left.monthlyCents)}.</p>}

      <details>
        <summary className="flex min-h-tap cursor-pointer items-center text-body font-semibold text-brand-ink">Como é calculada</summary>
        <p className="text-caption text-ink-3">Para cada etapa, contamos as empresas que passaram por ela e já terminaram (ganhas ou descartadas) e quantas viraram venda. Essa parte é aplicada ao valor das propostas abertas de empresas que estão nessa etapa agora. Empresas ainda abertas não entram no histórico.</p>
        <p className="mt-2 text-caption text-ink-3">Vale a versão atual de cada proposta, mesmo em rascunho ou vencida. A venda única não inclui a primeira mensalidade, que aparece no mensal. Empresas apagadas de vez saem do histórico.</p>
        <ul className="mt-2 divide-y divide-line">
          {stages.map((item) => <li key={item.stage} className="py-2.5">
            <p className="text-body font-semibold text-ink">{stageLabels[normalizeFunnelStage(item.stage)]}</p>
            <p className="text-caption text-ink-2 [overflow-wrap:anywhere]">{plural(item.proposals, 'proposta', 'propostas')}: {both(item.oneTimeCents, item.monthlyCents)}</p>
            <p className="text-caption text-ink-3">{item.rate === null
              ? `Histórico insuficiente: ${plural(item.decided, 'empresa encerrada', 'empresas encerradas')}, são precisas ${minimumOutcomes}.`
              : `${item.won} de ${item.decided} encerradas viraram venda (${formatPercent(item.rate * 100)}).`}</p>
          </li>)}
        </ul>
      </details>
    </div>}
  </Panel>;
}
