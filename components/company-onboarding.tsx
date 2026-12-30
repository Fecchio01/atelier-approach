'use client';

import { plural } from '@/lib/labels';
import { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ArrowLeftIcon, ArrowRightIcon, BuildingsIcon, CaretRightIcon, ChartLineUpIcon, CheckCircleIcon, MapPinIcon, RocketLaunchIcon, TargetIcon } from '@phosphor-icons/react';

import { finishOnboarding } from '@/app/configurar-empresa/actions';
import { isUnreadableMoney, parseCities, parseList, parseMoney } from '@/lib/company-fields';
import { BrandFields, defaultBrandDraft, type BrandDraft } from './brand-fields';
import { BrandLogo } from './brand-logo';
import { DarwinAvatar } from './darwin-avatar';
import { springs } from './motion-primitives';
import { Button, buttonClass, Field, TextArea } from './ui';

const steps = [
  { icon: BuildingsIcon, title: 'Qual é o nome da sua empresa?', hint: 'É como ela vai aparecer no sistema.' },
  { icon: RocketLaunchIcon, title: 'O que vocês fazem?', hint: 'O Darwin usa isso para escrever abordagens e responder sobre o seu negócio.' },
  { icon: TargetIcon, title: 'Para quais empresas vocês vendem?', hint: 'É o que o Darwin vai procurar todo dia. Até 5 tipos, separados por vírgula.' },
  { icon: MapPinIcon, title: 'Onde procurar?', hint: 'Uma cidade por linha. Deixe vazio para procurar no Brasil todo.' },
  { icon: ChartLineUpIcon, title: 'Como está a empresa hoje?', hint: 'Valores são opcionais e só a sua equipe vê.' }
];

export function CompanyOnboarding({ firstName }: { firstName: string }) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [brand, setBrand] = useState<BrandDraft | null>(null);
  const [form, setForm] = useState({ name: '', niche: '', offering: '', targets: '', cities: '', capital: '', profit: '', perDay: '10', clients: '' });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => { setError(''); setForm((current) => ({ ...current, [key]: event.target.value })); };

  function problem(index: number) {
    if (index === 0 && form.name.trim().length < 2) return 'Escreva o nome da empresa.';
    if (index === 1 && (form.niche.trim().length < 2 || form.offering.trim().length < 5)) return 'Conte o nicho e o que vocês fazem.';
    if (index === 2) {
      const targets = parseList(form.targets);
      if (!targets.length || targets.length > 5 || targets.some((target) => target.length < 2 || target.length > 60)) return 'Informe de 1 a 5 tipos de empresa.';
    }
    if (index === 3 && (parseCities(form.cities).includes(null) || parseCities(form.cities).length > 10)) return 'Use uma cidade por linha, assim: Niterói - RJ.';
    if (index === 4 && (isUnreadableMoney(form.capital) || isUnreadableMoney(form.profit))) return 'Não entendi o valor. Escreva assim: 1.500,50.';
    if (index === 4 && !(Number(form.perDay) >= 1 && Number(form.perDay) <= 20)) return 'Escolha de 1 a 20 empresas por dia.';
    return '';
  }

  async function next() {
    const issue = problem(step);
    if (issue) return setError(issue);
    if (step < steps.length - 1) { setDirection(1); return setStep(step + 1); }
    setSaving(true);
    const result = await finishOnboarding({
      name: form.name, niche: form.niche, offering: form.offering, targets: parseList(form.targets), cities: parseCities(form.cities),
      startingCapital: parseMoney(form.capital), monthlyProfit: parseMoney(form.profit),
      prospectsPerDay: Math.round(Number(form.perDay)), existingClients: form.clients.trim() ? Math.round(Number(form.clients)) : null,
      ...(brand ? { brand } : {})
    }).catch(() => ({ ok: false, message: 'Não consegui salvar agora. Tente de novo.' }));
    setSaving(false);
    if (result.ok) setDone(true);
    else setError(result.message ?? 'Não consegui salvar.');
  }

  const current = steps[step];
  const Icon = current.icon;

  return <MotionConfig reducedMotion="user">
    <main data-default-brand className="flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-canvas px-4 py-10 text-ink">
      <BrandLogo className="mb-8 w-[150px]" priority />
      <div className="w-full max-w-[34rem]">
        {!done && <div className="mb-4 px-1" role="progressbar" aria-label="Progresso da configuração" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
          <div className="flex justify-between gap-3 text-caption text-ink-3"><span className="min-w-0 [overflow-wrap:anywhere]">{firstName ? `Vamos lá, ${firstName}` : 'Vamos lá'}</span><span className="shrink-0 tabular-nums">{step + 1} de {steps.length}</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"><motion.div className="h-full rounded-full bg-brand" initial={false} animate={{ width: `${(step + 1) / steps.length * 100}%` }} transition={springs.ui} /></div>
        </div>}

        <div className="rounded-sheet bg-surface-1 p-5 shadow-raised sm:p-8">
          {done ? <motion.div className="text-center" initial={{ opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1 }} transition={springs.ui}>
            <CheckCircleIcon size={72} weight="duotone" aria-hidden="true" className="mx-auto text-brand-ink" />
            <h1 className="mt-5 text-largetitle font-bold [overflow-wrap:anywhere]">{form.name} está pronta</h1>
            <p className="mt-3 text-body text-ink-3">O Darwin vai procurar <strong className="text-ink">{plural(Number(form.perDay), 'empresa', 'empresas')} por dia</strong> ({parseList(form.targets).join(', ')}). A primeira pesquisa roda no próximo horário programado.</p>
            {/* A full load, so the page arrives with the company's colours. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className={buttonClass('primary', 'mt-7')}>Ver o que fazer hoje <ArrowRightIcon size={18} aria-hidden="true" /></a>
          </motion.div> : <form onSubmit={(event) => { event.preventDefault(); void next(); }} noValidate>
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div key={step} custom={direction} initial={{ opacity: 0, x: 32 * direction }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -32 * direction }} transition={springs.ui}>
                <div className="flex items-center justify-between">
                  <span className="flex size-14 items-center justify-center rounded-card bg-brand-soft text-brand-ink"><Icon size={30} weight="duotone" aria-hidden="true" /></span>
                  <span className="text-brand-ink"><DarwinAvatar size={48} /></span>
                </div>
                <h1 className="mt-5 text-title font-bold">{current.title}</h1>
                <p className="mt-2 text-body text-ink-3">{current.hint}</p>

                <div className="mt-5 space-y-4">
                  {step === 0 && <>
                    <Field label="Nome da empresa" autoFocus value={form.name} onChange={set('name')} maxLength={80} />
                    <details className="group min-w-0">
                      <summary className="flex min-h-tap cursor-pointer list-none items-center gap-2 text-body font-medium text-ink-2 [&::-webkit-details-marker]:hidden">
                        <CaretRightIcon size={14} aria-hidden="true" className="transition-transform group-open:rotate-90 motion-reduce:transition-none" /> Cores e logo (opcional)
                      </summary>
                      <div className="mt-2"><BrandFields draft={brand ?? defaultBrandDraft} onChange={setBrand} /></div>
                    </details>
                  </>}
                  {step === 1 && <>
                    <Field label="Nicho" autoFocus value={form.niche} onChange={set('niche')} maxLength={120} placeholder="Ex.: marketing digital" />
                    <TextArea label="O que vocês fazem" rows={3} value={form.offering} onChange={set('offering')} maxLength={600} placeholder="Ex.: criamos sites e cuidamos do Instagram de pequenos negócios" hint="Vende para franquias ou grandes redes? Escreva aqui. Sem isso o Darwin não sugere redes." />
                  </>}
                  {step === 2 && <>
                    <Field label="Tipos de empresa" autoFocus value={form.targets} onChange={set('targets')} placeholder="Ex.: barbearia, academia, pet shop" />
                    <div className="flex flex-wrap gap-2">{parseList(form.targets).slice(0, 5).map((target) => <motion.span layout key={target} initial={{ scale: .9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springs.ui} className="rounded-full bg-brand-soft px-3 py-1 text-caption text-brand-ink [overflow-wrap:anywhere]">{target}</motion.span>)}</div>
                  </>}
                  {step === 3 && <TextArea label="Cidades" autoFocus rows={4} value={form.cities} onChange={set('cities')} placeholder={'Niterói - RJ\nSão Gonçalo - RJ'} />}
                  {step === 4 && <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Capital inicial (R$)" autoFocus inputMode="decimal" value={form.capital} onChange={set('capital')} placeholder="Opcional" />
                    <Field label="Lucro mensal (R$)" inputMode="decimal" value={form.profit} onChange={set('profit')} placeholder="Opcional" hint="Se ainda não tem, deixe vazio." />
                    <Field label="Clientes que já tem" type="number" min={0} value={form.clients} onChange={set('clients')} placeholder="0" />
                    <Field label="Empresas por dia" type="number" min={1} max={20} value={form.perDay} onChange={set('perDay')} />
                  </div>}
                </div>
              </motion.div>
            </AnimatePresence>

            {error && <p role="alert" className="mt-4 text-body text-danger">{error}</p>}
            <div className="mt-7 flex items-center justify-between gap-3">
              <Button variant="quiet" onClick={() => { setError(''); setDirection(-1); setStep(step - 1); }} className={step === 0 ? 'invisible' : ''}><ArrowLeftIcon size={16} aria-hidden="true" /> Voltar</Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Preparando o Darwin…' : step === steps.length - 1 ? 'Criar empresa' : 'Continuar'} <ArrowRightIcon size={18} aria-hidden="true" />
              </Button>
            </div>
          </form>}
        </div>
      </div>
    </main>
  </MotionConfig>;
}
