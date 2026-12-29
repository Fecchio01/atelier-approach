'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import { saveCompanyAction } from '@/app/(app)/configuracoes/actions';
import { formatMoneyField, isUnreadableMoney, parseCities, parseList, parseMoney } from '@/lib/company-fields';
import type { CompanyFormValues } from '@/lib/company-values';

const field = 'mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-white/15 bg-[var(--atelier-surface-raised)] px-4 text-base text-white outline-none placeholder:text-white/25 focus:border-[var(--atelier-green)] sm:text-sm';

/** `onlyNumbers` is the finance version: capital, profit and clients. */
export function CompanyForm({ values, onlyNumbers = false }: { values: CompanyFormValues; onlyNumbers?: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [form, setForm] = useState({
    name: values.name,
    niche: values.niche,
    offering: values.offering,
    targets: values.targets.join(', '),
    cities: values.cities.map(({ city, state }) => `${city} - ${state}`).join('\n'),
    capital: formatMoneyField(values.startingCapital),
    profit: formatMoneyField(values.monthlyProfit),
    perDay: String(values.prospectsPerDay),
    clients: values.existingClients === null ? '' : String(values.existingClients)
  });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => { setResult(null); setForm((current) => ({ ...current, [key]: event.target.value })); };

  async function save(event: FormEvent) {
    event.preventDefault();
    const numbers = {
      startingCapital: parseMoney(form.capital),
      monthlyProfit: parseMoney(form.profit),
      existingClients: form.clients.trim() ? Math.round(Number(form.clients)) : null
    };
    const cities = parseCities(form.cities);
    if (isUnreadableMoney(form.capital) || isUnreadableMoney(form.profit)) return setResult({ ok: false, message: 'Não entendi o valor. Escreva assim: 1.500,50.' });
    if (!onlyNumbers && cities.includes(null)) return setResult({ ok: false, message: 'Use uma cidade por linha, assim: Niterói - RJ.' });
    setSaving(true);
    const response = await saveCompanyAction(onlyNumbers ? numbers : {
      ...numbers, name: form.name, niche: form.niche, offering: form.offering, targets: parseList(form.targets), cities,
      prospectsPerDay: Math.round(Number(form.perDay))
    }).catch(() => ({ ok: false, message: 'Não consegui salvar agora. Tente de novo.' }));
    setSaving(false);
    setResult(response);
    if (response.ok) router.refresh();
  }

  return <section className="rounded-2xl border border-[var(--atelier-line)] bg-[var(--atelier-surface)] p-4 sm:p-6" aria-labelledby="company-form-title">
    <h2 id="company-form-title" className="text-lg font-semibold">{onlyNumbers ? 'Números da empresa' : 'Dados da empresa'}</h2>
    <p className="mt-1 text-sm text-white/50">{onlyNumbers ? 'Informados por você. Não mudam as vendas registradas no funil.' : 'O Darwin usa essas informações para pesquisar e escrever abordagens.'}</p>
    <form onSubmit={(event) => void save(event)} noValidate className="mt-4 grid gap-4">
      {!onlyNumbers && <>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium">Nome da empresa<input className={field} value={form.name} onChange={set('name')} maxLength={80} /></label>
          <label className="text-sm font-medium">Nicho<input className={field} value={form.niche} onChange={set('niche')} maxLength={120} /></label>
        </div>
        <label className="text-sm font-medium">O que vocês fazem<textarea className={`${field} py-3`} rows={3} value={form.offering} onChange={set('offering')} maxLength={600} /><span className="mt-1 block text-xs font-normal text-white/40">Vende para franquias ou grandes redes? Escreva aqui. Sem isso o Darwin não sugere redes.</span></label>
        <label className="text-sm font-medium">Tipos de empresa que o Darwin procura<input className={field} value={form.targets} onChange={set('targets')} placeholder="Até 5, separados por vírgula" /></label>
        <label className="text-sm font-medium">Cidades<textarea className={`${field} py-3`} rows={3} value={form.cities} onChange={set('cities')} placeholder="Uma por linha: Niterói - RJ. Vazio procura no Brasil todo." /></label>
      </>}
      <div className={`grid gap-4 sm:grid-cols-2 ${onlyNumbers ? 'lg:grid-cols-3' : ''}`}>
        <label className="text-sm font-medium">Capital inicial (R$)<input inputMode="decimal" className={field} value={form.capital} onChange={set('capital')} placeholder="Não informado" /></label>
        <label className="text-sm font-medium">Lucro mensal (R$)<input inputMode="decimal" className={field} value={form.profit} onChange={set('profit')} placeholder="Não informado" /></label>
        <label className="text-sm font-medium">Clientes que já tem<input type="number" min={0} className={field} value={form.clients} onChange={set('clients')} placeholder="Não informado" /></label>
        {!onlyNumbers && <label className="text-sm font-medium">Empresas por dia<input type="number" min={1} max={20} className={field} value={form.perDay} onChange={set('perDay')} /></label>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[var(--atelier-green)] px-5 font-semibold text-[#101507] hover:bg-[var(--atelier-green-hover)] disabled:opacity-60">{saving ? 'Salvando…' : 'Salvar'}</button>
        {result && <p role="status" className={`text-sm ${result.ok ? 'text-[var(--atelier-green)]' : 'text-red-300'}`}>{result.message}</p>}
      </div>
    </form>
  </section>;
}
