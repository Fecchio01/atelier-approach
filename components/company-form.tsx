'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import { saveCompanyAction } from '@/app/(app)/configuracoes/actions';
import { toWhatsAppHref } from '@/lib/contact-links';
import { formatMoneyField, isUnreadableMoney, parseCities, parseList, parseMoney } from '@/lib/company-fields';
import type { CompanyFormValues } from '@/lib/company-values';
import { Button, Field, Group, Row, TextArea } from './ui';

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
    clients: values.existingClients === null ? '' : String(values.existingClients),
    whatsapp: values.whatsapp ?? ''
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
    if (!onlyNumbers && form.whatsapp.trim() && !toWhatsAppHref(form.whatsapp)) return setResult({ ok: false, message: 'Confira o WhatsApp: use DDD e número, como (21) 99999-8888.' });
    setSaving(true);
    const response = await saveCompanyAction(onlyNumbers ? numbers : {
      ...numbers, name: form.name, niche: form.niche, offering: form.offering, targets: parseList(form.targets), cities,
      prospectsPerDay: Math.round(Number(form.perDay)), whatsapp: form.whatsapp
    }).catch(() => ({ ok: false, message: 'Não consegui salvar agora. Tente de novo.' }));
    setSaving(false);
    setResult(response);
    if (response.ok) router.refresh();
  }

  const pair = 'flex-col !items-stretch sm:flex-row sm:!items-start';

  return <form onSubmit={(event) => void save(event)} noValidate className="space-y-4">
    {!onlyNumbers && <Group title="Dados da empresa" footer="O Darwin usa essas informações para pesquisar e escrever abordagens.">
      <Row className={pair}>
        <Field label="Nome da empresa" value={form.name} onChange={set('name')} maxLength={80} className="sm:flex-1" />
        <Field label="Nicho" value={form.niche} onChange={set('niche')} maxLength={120} className="sm:flex-1" />
      </Row>
      <Row><Field label="WhatsApp para clientes" type="tel" inputMode="tel" value={form.whatsapp} onChange={set('whatsapp')} maxLength={40} placeholder="(21) 99999-8888" hint="Opcional. É o botão “Chamar no WhatsApp” do link da proposta." className="flex-1" /></Row>
      <Row><TextArea label="O que vocês fazem" rows={3} value={form.offering} onChange={set('offering')} maxLength={600} hint="Vende para franquias ou grandes redes? Escreva aqui. Sem isso o Darwin não sugere redes." className="flex-1" /></Row>
      <Row><Field label="Tipos de empresa que o Darwin procura" value={form.targets} onChange={set('targets')} placeholder="Até 5, separados por vírgula" className="flex-1" /></Row>
      <Row><TextArea label="Cidades" rows={3} value={form.cities} onChange={set('cities')} placeholder="Niterói - RJ" hint="Uma por linha. Vazio procura no Brasil todo." className="flex-1" /></Row>
    </Group>}
    <Group title={onlyNumbers ? 'Números da empresa' : 'Números'} footer={onlyNumbers ? 'Informados por você. Não mudam as vendas registradas no funil.' : undefined}>
      <Row className={pair}>
        <Field label="Capital inicial (R$)" inputMode="decimal" value={form.capital} onChange={set('capital')} placeholder="Não informado" className="sm:flex-1" />
        <Field label="Lucro mensal (R$)" inputMode="decimal" value={form.profit} onChange={set('profit')} placeholder="Não informado" className="sm:flex-1" />
      </Row>
      <Row className={pair}>
        <Field label="Clientes que já tem" type="number" min={0} value={form.clients} onChange={set('clients')} placeholder="Não informado" className="sm:flex-1" />
        {!onlyNumbers && <Field label="Empresas por dia" type="number" min={1} max={20} value={form.perDay} onChange={set('perDay')} className="sm:flex-1" />}
      </Row>
    </Group>
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</Button>
      {result && <p role="status" className={`text-body ${result.ok ? 'text-brand-ink' : 'text-danger'}`}>{result.message}</p>}
    </div>
  </form>;
}
