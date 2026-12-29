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

const field = 'mt-2 block min-h-12 w-full rounded-xl border border-white/15 bg-[var(--atelier-surface-raised)] px-4 text-base text-white outline-none placeholder:text-white/25 focus:border-[var(--atelier-green)]';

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
    <main data-theme-legacy className="flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-black px-5 py-10 text-white">
      <BrandLogo className="mb-8 w-[150px]" priority />
      <div className="w-full max-w-[560px]">
        {!done && <div className="mb-5" role="progressbar" aria-label="Progresso da configuração" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
          <div className="flex justify-between text-xs text-white/45"><span>{firstName ? `Vamos lá, ${firstName}` : 'Vamos lá'}</span><span className="tabular-nums">{step + 1} de {steps.length}</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full rounded-full bg-[var(--atelier-green)]" initial={false} animate={{ width: `${(step + 1) / steps.length * 100}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} /></div>
        </div>}

        <div className="rounded-3xl border border-[var(--atelier-line)] bg-[var(--atelier-surface)] p-6 shadow-[0_30px_80px_rgba(0,0,0,.45)] sm:p-9">
          {done ? <motion.div className="text-center" initial={{ opacity: 0, scale: .92 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 18 }}>
            <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: .15, type: 'spring', stiffness: 200, damping: 12 }}><CheckCircleIcon size={76} weight="duotone" className="mx-auto text-[var(--atelier-green)]" /></motion.div>
            <h1 className="mt-5 text-3xl font-semibold tracking-[-0.04em]">{form.name} está pronta</h1>
            <p className="mt-3 text-sm leading-6 text-white/60">O Darwin vai procurar <strong className="text-white">{plural(Number(form.perDay), 'empresa', 'empresas')} por dia</strong> ({parseList(form.targets).join(', ')}). A primeira pesquisa roda no próximo horário programado.</p>
            {/* A full load, so the page arrives with the company's colours. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="mt-7 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--atelier-green)] px-6 font-semibold text-[#101507]">Abrir o painel <ArrowRightIcon size={18} /></a>
          </motion.div> : <form onSubmit={(event) => { event.preventDefault(); void next(); }} noValidate>
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div key={step} custom={direction} initial={{ opacity: 0, x: 48 * direction }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -48 * direction }} transition={{ duration: .24, ease: [.22, .61, .36, 1] }}>
                <div className="flex items-center justify-between">
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-[var(--atelier-green)]/10 text-[var(--atelier-green)]"><Icon size={30} weight="duotone" /></span>
                  <DarwinAvatar size={48} />
                </div>
                <h1 className="mt-5 text-2xl font-semibold tracking-[-0.035em] sm:text-3xl">{current.title}</h1>
                <p className="mt-2 text-sm leading-6 text-white/55">{current.hint}</p>

                <div className="mt-5 space-y-4">
                  {step === 0 && <>
                    <label className="block text-sm font-medium">Nome da empresa<input autoFocus className={field} value={form.name} onChange={set('name')} maxLength={80} /></label>
                    <details className="group min-w-0">
                      <summary className="flex min-h-tap cursor-pointer list-none items-center gap-2 text-body font-medium text-ink-2 [&::-webkit-details-marker]:hidden">
                        <CaretRightIcon size={14} aria-hidden="true" className="transition-transform group-open:rotate-90 motion-reduce:transition-none" /> Cores e logo (opcional)
                      </summary>
                      <div className="mt-2"><BrandFields draft={brand ?? defaultBrandDraft} onChange={setBrand} /></div>
                    </details>
                  </>}
                  {step === 1 && <>
                    <label className="block text-sm font-medium">Nicho<input autoFocus className={field} value={form.niche} onChange={set('niche')} maxLength={120} placeholder="Ex.: marketing digital" /></label>
                    <label className="block text-sm font-medium">O que vocês fazem<textarea className={`${field} py-3`} rows={3} value={form.offering} onChange={set('offering')} maxLength={600} placeholder="Ex.: criamos sites e cuidamos do Instagram de pequenos negócios" /><span className="mt-1 block text-xs font-normal text-white/40">Vende para franquias ou grandes redes? Escreva aqui. Sem isso o Darwin não sugere redes.</span></label>
                  </>}
                  {step === 2 && <>
                    <label className="block text-sm font-medium">Tipos de empresa<input autoFocus className={field} value={form.targets} onChange={set('targets')} placeholder="Ex.: barbearia, academia, pet shop" /></label>
                    <div className="flex flex-wrap gap-2">{parseList(form.targets).slice(0, 5).map((target) => <motion.span layout key={target} initial={{ scale: .6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-full border border-[var(--atelier-green)]/40 bg-[var(--atelier-green)]/10 px-3 py-1 text-xs text-[var(--atelier-green)]">{target}</motion.span>)}</div>
                  </>}
                  {step === 3 && <label className="block text-sm font-medium">Cidades<textarea autoFocus className={`${field} py-3`} rows={4} value={form.cities} onChange={set('cities')} placeholder={'Niterói - RJ\nSão Gonçalo - RJ'} /></label>}
                  {step === 4 && <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium">Capital inicial (R$)<input autoFocus inputMode="decimal" className={field} value={form.capital} onChange={set('capital')} placeholder="Opcional" /></label>
                    <label className="block text-sm font-medium">Lucro mensal (R$)<input inputMode="decimal" className={field} value={form.profit} onChange={set('profit')} placeholder="Se ainda não tem, deixe vazio" /></label>
                    <label className="block text-sm font-medium">Clientes que já tem<input type="number" min={0} className={field} value={form.clients} onChange={set('clients')} placeholder="0" /></label>
                    <label className="block text-sm font-medium">Empresas por dia<input type="number" min={1} max={20} className={field} value={form.perDay} onChange={set('perDay')} /></label>
                  </div>}
                </div>
              </motion.div>
            </AnimatePresence>

            {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
            <div className="mt-7 flex items-center justify-between">
              <button type="button" onClick={() => { setError(''); setDirection(-1); setStep(step - 1); }} className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-white/55 hover:text-white ${step === 0 ? 'invisible' : ''}`}><ArrowLeftIcon size={16} /> Voltar</button>
              <button type="submit" disabled={saving} className="flex min-h-12 items-center gap-2 rounded-xl bg-[var(--atelier-green)] px-6 font-semibold text-[#101507] hover:bg-[var(--atelier-green-hover)] disabled:opacity-60">
                {saving ? 'Preparando o Darwin…' : step === steps.length - 1 ? 'Criar empresa' : 'Continuar'} <ArrowRightIcon size={18} />
              </button>
            </div>
          </form>}
        </div>
      </div>
    </main>
  </MotionConfig>;
}
