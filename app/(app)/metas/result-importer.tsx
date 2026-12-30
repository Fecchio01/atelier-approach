'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FilePdfIcon, TrashIcon } from '@phosphor-icons/react';

import { Button, buttonClass, Card, fieldClass } from '@/components/ui';
import { Sheet } from '@/components/ui/sheet';

import { isMoneyEntry, parseMoney } from '@/lib/company-fields';
import type { CustomGoalMetric } from '@/lib/custom-goals';
import type { GoalMetricKey } from '@/lib/metrics';
import { getLocalDayWindow } from '@/lib/goal-periods';
import { parseResultDocumentText } from '@/lib/result-pdf';
import { readGoalPdfText } from '@/lib/read-goal-pdf';

type DraftRow = { id: string; label: string; metricKey: GoalMetricKey | null; customGoalId: string | null; unit: string | null; value: string };
type HistoryBatch = {
  id: string; fileName: string; periodStart: string; periodEnd: string; createdAt: string;
  rows: Array<{ label: string; metricKey: GoalMetricKey | null; customGoalId: string | null; value: string | number; unit: string | null }>;
};

const metricOptions: Array<{ key: GoalMetricKey; label: string }> = [
  { key: 'approaches', label: 'Abordagens' }, { key: 'interests', label: 'Interesses / qualificados' },
  { key: 'meetings', label: 'Reuniões' }, { key: 'sales', label: 'Vendas fechadas' },
  { key: 'proposalsSent', label: 'Propostas enviadas' },
  { key: 'revenue', label: 'Receita' }, { key: 'mrr', label: 'Mensalidade (MRR)' },
  { key: 'followUpsCompleted', label: 'Retornos concluídos' }, { key: 'conversionRate', label: 'Taxa de conversão' }
];

const typedValue = (row: DraftRow) => isMoneyEntry(row.metricKey, row.unit) ? parseMoney(row.value) ?? Number.NaN : Number(row.value.replace(',', '.'));

function dateRange(start: string, inclusiveEnd: string) {
  const date = (value: string) => new Date(`${value}T12:00:00.000Z`);
  const nextDate = date(inclusiveEnd);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  return { periodStart: getLocalDayWindow(date(start)).start, periodEnd: getLocalDayWindow(nextDate).start };
}

function normalized(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
}

function displayPeriod(start: string, end: string) {
  const formatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${formatter.format(new Date(start))} – ${formatter.format(new Date(new Date(end).getTime() - 1))}`;
}

export function ResultImporter({ customGoals, disabled, onActivityChange }: {
  customGoals: CustomGoalMetric[];
  disabled?: boolean;
  onActivityChange?: (active: boolean) => void;
}) {
  const router = useRouter();
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [history, setHistory] = useState<HistoryBatch[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmAdditional, setConfirmAdditional] = useState(false);
  const [removing, setRemoving] = useState<HistoryBatch | null>(null);

  const customByIdentity = useMemo(() => new Map(customGoals.map((goal) => [`${normalized(goal.name)}|${normalized(goal.unit ?? '')}`, goal.id])), [customGoals]);

  async function refreshHistory() {
    const response = await fetch('/api/metric-imports', { cache: 'no-store' });
    if (!response.ok) return;
    const payload = await response.json() as { imports?: HistoryBatch[] };
    setHistory(payload.imports ?? []);
  }

  useEffect(() => { void refreshHistory(); }, []);

  // Coming from another screen, the address points here before this part exists, so nothing scrolls.
  useEffect(() => {
    if (window.location.hash === '#importar') document.getElementById('importar')?.scrollIntoView({ block: 'start' });
  }, []);

  async function handleFile(file?: File) {
    setError(''); setNotice(''); setRows([]); setFileName(file?.name ?? ''); setPeriodStart(''); setPeriodEnd(''); setConfirmAdditional(false);
    if (!file) return;
    setBusy(true); onActivityChange?.(true);
    try {
      const parsed = parseResultDocumentText(await readGoalPdfText(file));
      setPeriodStart(parsed.period?.start ?? '');
      setPeriodEnd(parsed.period?.end ?? '');
      const nextRows = parsed.rows.map((row, index) => ({
        id: `${index}-${crypto.randomUUID()}`, label: row.label,
        metricKey: row.metricKey,
        customGoalId: row.metricKey ? null : customByIdentity.get(`${normalized(row.label)}|${normalized(row.unit ?? '')}`) ?? null,
        unit: row.unit, value: row.value === null ? '' : String(row.value)
      }));
      if (!nextRows.length) { setError('Não encontrei totais em formato reconhecível. Inclua linhas no formato “Indicador: total” e revise o período.'); return; }
      setRows(nextRows);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível ler esse PDF. Tente outro arquivo.');
    } finally { setBusy(false); onActivityChange?.(false); }
  }

  function updateRow(id: string, changes: Partial<DraftRow>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...changes } : row));
    setConfirmAdditional(false);
    setError(''); setNotice('');
  }

  function updatePeriod(setter: (value: string) => void, value: string) {
    setter(value); setConfirmAdditional(false); setError(''); setNotice('');
  }

  async function save() {
    if (busy || !fileName) return;
    if (!periodStart || !periodEnd || periodStart > periodEnd) { setError('Informe um período válido antes de salvar.'); return; }
    if (rows.length === 0 || rows.some((row) => !row.label.trim() || !row.value.trim() || !Number.isFinite(typedValue(row)) || typedValue(row) < 0 || (!row.metricKey && !row.customGoalId))) {
      setError('Revise os indicadores, valores e vínculos personalizados antes de salvar.'); return;
    }
    setBusy(true); onActivityChange?.(true); setError(''); setNotice('Salvando os resultados…');
    try {
      const range = dateRange(periodStart, periodEnd);
      const response = await fetch('/api/metric-imports', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fileName, ...range, confirmAdditional,
          rows: rows.map((row) => ({ metricKey: row.metricKey, customGoalId: row.customGoalId, label: row.label.trim(), unit: row.unit, value: typedValue(row) }))
        })
      });
      const result = await response.json() as { error?: string; duplicate?: boolean; batch?: { periodStart: string } };
      const movedToCycle = result.batch !== undefined && new Date(result.batch.periodStart).getTime() !== range.periodStart.getTime();
      if (response.status === 409) { setConfirmAdditional(true); setNotice(''); setError(`${result.error ?? 'Já existe um lote neste período.'} Confirme explicitamente para somar este novo lote.`); return; }
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar a importação.');
      setNotice(result.duplicate ? 'Este conteúdo já foi importado para esse período; nenhum valor foi somado novamente.' : movedToCycle ? 'Resultados importados e somados ao ciclo em andamento.' : 'Resultados importados e salvos. Metas, painel e relatórios serão atualizados para este período.');
      setRows([]); setFileName(''); setConfirmAdditional(false); router.refresh(); await refreshHistory();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar os resultados. Sua revisão continua disponível.');
      setNotice('');
    } finally { setBusy(false); onActivityChange?.(false); }
  }

  async function remove(batchId: string) {
    setRemoving(null);
    setError(''); setNotice('');
    const response = await fetch(`/api/metric-imports/${encodeURIComponent(batchId)}`, { method: 'DELETE' });
    if (!response.ok) { setError('Não foi possível remover este lote.'); return; }
    router.refresh();
    await refreshHistory();
  }

  const label = 'grid min-w-0 content-start gap-1.5 text-caption text-ink-3';
  const batchRow = (batch: HistoryBatch) => <li key={batch.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line py-2.5 first:border-0">
    <div className="min-w-0 flex-1 basis-56">
      <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{batch.fileName}</p>
      <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{displayPeriod(batch.periodStart, batch.periodEnd)} · {batch.rows.map((row) => `${row.label}: ${row.value}${row.unit ? ` ${row.unit}` : ''}`).join(' · ')}</p>
    </div>
    <Button variant="quiet" disabled={disabled || busy} onClick={() => setRemoving(batch)}>Remover lote</Button>
  </li>;

  return <section aria-labelledby="result-import-heading" aria-busy={busy}>
    <Card className="min-w-0 p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="result-import-heading" className="text-headline font-semibold text-ink">Importar resultados (PDF)</h2>
          <p className="text-caption text-ink-3">Totais realizados por indicador e período. O PDF é lido no seu aparelho; só os valores revisados são salvos.</p>
        </div>
        <label className={buttonClass('secondary', 'cursor-pointer focus-within:outline-2 focus-within:outline-brand-ink has-[:disabled]:opacity-45')}>
          <FilePdfIcon size={18} aria-hidden="true" />
          {busy ? 'Lendo / salvando…' : fileName ? 'Escolher outro PDF' : 'Selecionar PDF'}
          <input aria-label="Importar resultados de PDF" type="file" accept="application/pdf,.pdf" disabled={disabled || busy} onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void handleFile(file); }} className="sr-only" />
        </label>
      </div>

      {fileName && <p className="mt-3 text-caption text-ink-3 [overflow-wrap:anywhere]">Arquivo lido: <span className="text-ink-2">{fileName}</span></p>}
      {rows.length > 0 && <div className="mt-4 space-y-4 border-t border-line pt-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Início do período<input aria-label="Início do período dos resultados" type="date" value={periodStart} onChange={(event) => updatePeriod(setPeriodStart, event.target.value)} className={fieldClass} /></label>
          <label className={label}>Fim do período<input aria-label="Fim do período dos resultados" type="date" value={periodEnd} onChange={(event) => updatePeriod(setPeriodEnd, event.target.value)} className={fieldClass} /></label>
        </div>
        <p className="text-caption text-ink-3">Confira cada total. Valores desconhecidos precisam ser vinculados a um indicador personalizado já cadastrado neste ciclo.</p>
        <ul className="divide-y divide-line">
          {rows.map((row, index) => <li key={row.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem_auto] sm:items-end">
            <label className={label}>Indicador / descrição<input aria-label={`Indicador importado ${index + 1}`} value={row.label} maxLength={80} onChange={(event) => updateRow(row.id, { label: event.target.value })} className={fieldClass} /></label>
            <label className={label}>Contabilizar como<select aria-label={`Vínculo do indicador importado ${index + 1}`} value={row.metricKey ?? (row.customGoalId ? `custom:${row.customGoalId}` : '')} onChange={(event) => {
              const value = event.target.value;
              if (value.startsWith('custom:')) {
                const custom = customGoals.find((goal) => goal.id === value.slice(7));
                updateRow(row.id, { metricKey: null, customGoalId: custom?.id ?? null, unit: custom?.unit ?? null });
              } else updateRow(row.id, { metricKey: (value || null) as GoalMetricKey | null, customGoalId: null, unit: value === 'revenue' || value === 'mrr' ? 'R$' : value === 'conversionRate' ? '%' : null });
            }} className={fieldClass}><option value="">Selecione…</option>{metricOptions.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}{customGoals.map((goal) => <option key={goal.id} value={`custom:${goal.id}`}>Personalizado: {goal.name}</option>)}</select></label>
            <label className={label}>Realizado{row.unit ? ` (${row.unit})` : ''}<input aria-label={`Valor realizado ${index + 1}`} type={isMoneyEntry(row.metricKey, row.unit) ? 'text' : 'number'} inputMode="decimal" min="0" step="any" value={row.value} onChange={(event) => updateRow(row.id, { value: event.target.value })} className={fieldClass} /></label>
            <button type="button" aria-label={`Remover linha importada ${index + 1}`} onClick={() => { setRows((current) => current.filter((item) => item.id !== row.id)); setConfirmAdditional(false); }} className="inline-flex size-tap items-center justify-center justify-self-end rounded-control text-ink-3 hover:bg-danger/10 hover:text-danger desk:size-9"><TrashIcon size={18} aria-hidden="true" /></button>
          </li>)}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <span className="min-w-0 text-caption text-ink-3">{periodStart && periodEnd ? `Período: ${periodStart} a ${periodEnd} (datas locais)` : 'O período não foi identificado; informe as duas datas.'}</span>
          <Button disabled={busy || disabled} onClick={() => void save()}>{busy ? 'Salvando…' : confirmAdditional ? 'Confirmar lote adicional e somar' : 'Salvar resultados revisados'}</Button>
        </div>
      </div>}
      {error && <p role="alert" className="mt-3 rounded-control bg-danger/10 p-3 text-body text-danger">{error}</p>}
      {notice && <p role="status" className="mt-3 text-caption text-ink-2">{notice}</p>}

      {history.length > 0 && <div className="mt-4 border-t border-line pt-3">
        <h3 className="text-body font-semibold text-ink">Importações salvas</h3>
        <ul className="mt-1">{history.slice(0, 3).map(batchRow)}</ul>
        {history.length > 3 && <details className="border-t border-line">
          <summary className="flex min-h-tap cursor-pointer items-center text-body font-semibold text-brand-ink">Ver as outras {history.length - 3} importações</summary>
          <ul>{history.slice(3).map(batchRow)}</ul>
        </details>}
      </div>}
    </Card>

    <Sheet open={removing !== null} onClose={() => setRemoving(null)} title="Remover este lote?" description="Só os valores importados saem. Os registros do funil e os relatórios diários já fechados não mudam.">
      <p className="mt-3 text-body text-ink-2 [overflow-wrap:anywhere]">{removing?.fileName}</p>
      <div className="mt-5 flex flex-col gap-2 md:flex-row-reverse">
        <Button variant="danger" onClick={() => { if (removing) void remove(removing.id); }}>Confirmar remoção do lote</Button>
        <Button onClick={() => setRemoving(null)}>Manter lote</Button>
      </div>
    </Sheet>
  </section>;
}
