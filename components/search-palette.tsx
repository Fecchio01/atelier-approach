'use client';

import { startTransition, useEffect, useId, useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeftIcon, ArrowsLeftRightIcon, BuildingOfficeIcon, CheckSquareIcon, FileArrowUpIcon, FileCsvIcon, FileTextIcon, MagnifyingGlassIcon, PlusIcon, SignOutIcon, UserPlusIcon, XIcon } from '@phosphor-icons/react';

import { actionsFor, isSearchShortcut, matchesCommand, type Action } from '@/lib/command-search';
import { requestExport } from '@/lib/export-request';
import { postAccountAction } from './account-actions';
import { loadDeviceAccounts, type DeviceAccounts } from './account-switcher';
import { CrmTaskForm, type CrmTaskFormMember } from './crm-task-form';
import { DarwinAvatar } from './darwin-avatar';
import { DarwinButton } from './darwin-button';
import { destinations } from './destinations';
import { openSearchEvent } from './search-trigger';
import { useToast } from './ui/toast';

type Company = { id: string; name: string; phone: string | null; stage: string };
type Step = { name: 'search' } | { name: 'pick-company'; purpose: 'task' | 'proposal' } | { name: 'task'; company: Company };
type Icon = ComponentType<{ size?: number; 'aria-hidden'?: 'true' }>;
type Option = { key: string; group: string; label: string; detail?: string; Icon: Icon; run: () => void };

const actionIcons: Record<Action['id'], Icon> = {
  task: CheckSquareIcon,
  proposal: FileTextIcon,
  research: MagnifyingGlassIcon,
  darwin: DarwinAvatar as Icon,
  invite: UserPlusIcon,
  import: FileArrowUpIcon,
  'export-companies': FileCsvIcon,
  'export-sales': FileCsvIcon,
  'export-report': FileCsvIcon,
  signout: SignOutIcon
};

/** ⌘K: screens, actions, companies and, when all else fails, Darwin. */
export function SearchPalette({ user, navigate, onSignOut }: {
  user: { id?: string; role?: string | null };
  navigate: (href: string, label: string) => void;
  onSignOut: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>({ name: 'search' });
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ companies: Company[]; loading: boolean; failed: boolean }>({ companies: [], loading: false, failed: false });
  const [active, setActive] = useState(0);
  const [members, setMembers] = useState<CrmTaskFormMember[] | null>(null);
  const [membersFailed, setMembersFailed] = useState(false);
  const [device, setDevice] = useState<DeviceAccounts | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const notify = useToast();
  const id = useId();
  const text = query.trim();

  function reset(next: Step) {
    setStep(next);
    setQuery('');
    setActive(0);
    setFound({ companies: [], loading: false, failed: false });
  }

  function show(from: HTMLElement | null) {
    const element = dialog.current;
    if (!element || element.open) return;
    opener.current = from;
    reset({ name: 'search' });
    element.showModal();
    setOpen(true);
    input.current?.focus();
  }

  function close() {
    if (!dialog.current?.open) return;
    dialog.current.close();
    setOpen(false);
    opener.current?.focus();
  }

  useEffect(() => {
    const apple = /Mac|iPhone|iPad/.test(navigator.platform);
    const shortcut = (event: globalThis.KeyboardEvent) => {
      if (!isSearchShortcut(event, apple)) return;
      event.preventDefault();
      if (dialog.current?.open) close();
      else show(document.activeElement as HTMLElement | null);
    };
    const requested = (event: Event) => show((event as CustomEvent<{ opener?: HTMLElement }>).detail?.opener ?? null);
    window.addEventListener('keydown', shortcut);
    window.addEventListener(openSearchEvent, requested);
    return () => {
      window.removeEventListener('keydown', shortcut);
      window.removeEventListener(openSearchEvent, requested);
    };
    // The listeners only use refs and state setters, which never change.
  }, []);

  useEffect(() => {
    if (!open || step.name === 'task' || text.length < 2) {
      setFound({ companies: [], loading: false, failed: false });
      return;
    }
    // Aborting on every change keeps a late answer from replacing a newer one.
    const request = new AbortController();
    setFound((current) => ({ ...current, loading: true, failed: false }));
    const wait = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/companies?q=${encodeURIComponent(text)}`, { signal: request.signal, cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        const { companies } = await response.json() as { companies: Company[] };
        if (!request.signal.aborted) setFound({ companies, loading: false, failed: false });
      } catch {
        if (!request.signal.aborted) setFound({ companies: [], loading: false, failed: true });
      }
    }, 120);
    return () => {
      window.clearTimeout(wait);
      request.abort();
    };
  }, [open, step.name, text]);

  // Read on each opening: which accounts still open is only known by asking.
  useEffect(() => {
    if (!open) return setDevice(null);
    let current = true;
    loadDeviceAccounts().then((found) => { if (current) setDevice(found); }, () => {});
    return () => { current = false; };
  }, [open]);

  // Every step but the form is driven from the field, so it keeps the focus.
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open, step.name]);

  async function startTask(company: Company) {
    reset({ name: 'task', company });
    setMembers(null);
    setMembersFailed(false);
    try {
      const response = await fetch('/api/crm/tasks', { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      setMembers((await response.json() as { members: CrmTaskFormMember[] }).members);
    } catch {
      setMembersFailed(true);
    }
  }

  function openCompany(company: Company, proposal = false) {
    close();
    // The funnel screen opens the record itself when it already has the company.
    const request = new CustomEvent('atelier:open-company', { detail: { id: company.id, proposal }, cancelable: true });
    if (window.dispatchEvent(request)) navigate(`/crm?lead=${encodeURIComponent(company.id)}${proposal ? '&proposta=nova' : ''}`, 'Funil');
  }

  function askDarwin(question?: string) {
    close();
    window.dispatchEvent(new CustomEvent('atelier:open-darwin', { detail: { question } }));
  }

  function runAction(action: Action) {
    if (action.id === 'task' || action.id === 'proposal') {
      reset({ name: 'pick-company', purpose: action.id });
      return;
    }
    if (action.id === 'darwin') return askDarwin();
    close();
    if (action.spreadsheet) requestExport(action.spreadsheet);
    else if (action.id === 'signout') startTransition(() => { void onSignOut(); });
    else if (action.href) navigate(action.href, action.label);
  }

  const companyOptions: Option[] = found.companies.map((company) => ({
    key: `company-${company.id}`,
    group: 'Empresas',
    label: company.name,
    detail: [company.stage, company.phone].filter(Boolean).join(' · '),
    Icon: BuildingOfficeIcon,
    run: () => step.name !== 'pick-company' ? openCompany(company)
      : step.purpose === 'proposal' ? openCompany(company, true) : void startTask(company)
  }));
  const actionOptions: Option[] = actionsFor(user.role)
    // The spreadsheets wait to be asked for: the list that opens stays short.
    .filter((action) => text ? matchesCommand(text, action) : !action.spreadsheet)
    .map((action) => ({ key: action.id, group: 'Ações', label: action.label, Icon: actionIcons[action.id], run: () => runAction(action) }));
  const accountOptions: Option[] = !device ? [] : [
    ...device.accounts.flatMap((account) => account.current || !account.ok ? [] : [{
      key: `account-${account.id}`, group: 'Contas', label: `Trocar para ${account.company}`, detail: account.name, Icon: ArrowsLeftRightIcon as Icon,
      keywords: `conta empresa ${account.name}`, run: () => { close(); postAccountAction('switch', user.id ?? '', account.id); }
    }]),
    ...device.accounts.length >= device.max ? [] : [{
      key: 'account-add', group: 'Contas', label: 'Adicionar conta', Icon: PlusIcon as Icon,
      keywords: 'trocar outra empresa entrar', run: () => { close(); postAccountAction('add', user.id ?? ''); }
    }]
  ].filter((option) => !text || matchesCommand(text, option));
  const screenOptions: Option[] = destinations
    .filter((item) => !text || matchesCommand(text, item))
    .map((item) => ({ key: item.href, group: 'Telas', label: item.label, Icon: item.Icon as Icon, run: () => { close(); navigate(item.href, item.label); } }));

  let options: Option[] = companyOptions;
  if (step.name === 'search') {
    const commands = [...actionOptions, ...accountOptions];
    // What was typed is in the name of an action but of no screen ("tarefa"): the action leads.
    const named = (list: Option[]) => list.some((option) => matchesCommand(text, option));
    options = !text ? [...commands, ...screenOptions]
      : named(commands) && !named(screenOptions) ? [...commands, ...screenOptions, ...companyOptions]
        : [...screenOptions, ...commands, ...companyOptions];
    // While the companies are still coming, Enter must not fall through to Darwin.
    if (text.length >= 2 && !(found.loading && !options.length)) {
      options = [...options, { key: 'ask', group: 'Darwin', label: 'Perguntar ao Darwin', detail: `“${text}”`, Icon: DarwinAvatar as Icon, run: () => askDarwin(text) }];
    }
  }
  const selected = Math.min(active, Math.max(0, options.length - 1));
  const optionId = (index: number) => `${id}-option-${index}`;
  const groups = [...new Set(options.map(({ group }) => group))];

  useEffect(() => {
    if (open) document.getElementById(optionId(selected))?.scrollIntoView({ block: 'nearest' });
  }, [open, selected]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.nativeEvent.isComposing) options[selected]?.run();
      return;
    }
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!move || !options.length) return;
    event.preventDefault();
    setActive((selected + move + options.length) % options.length);
  }

  const status = step.name === 'task' ? ''
    : found.failed ? 'Não consegui buscar as empresas agora. Tente de novo.'
      : found.loading && !found.companies.length ? 'Buscando…'
        : step.name === 'pick-company'
          ? text.length < 2 ? 'Digite o nome ou o telefone da empresa.' : found.companies.length ? '' : 'Nenhuma empresa encontrada.'
          : text.length >= 2 && !companyOptions.length && !screenOptions.length && !actionOptions.length && !accountOptions.length ? 'Nada encontrado.' : '';

  return <dialog
    ref={dialog}
    data-ui="search"
    aria-label="Busca"
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}
    className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-start justify-center border-0 bg-transparent p-0 text-ink backdrop:bg-[var(--ui-scrim,rgba(0,0,0,0.6))] open:flex"
  >
    {/* The input stays mounted while closed, so opening can focus it inside the same tap. */}
    <div className="material-sheet flex h-full w-full flex-col overflow-hidden pt-[env(safe-area-inset-top)] shadow-float md:mt-[12vh] md:h-auto md:max-h-[min(36rem,76vh)] md:w-[38rem] md:rounded-sheet md:border md:border-line md:pt-0">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2">
        {step.name !== 'search' ? <button type="button" aria-label="Voltar para a busca" onClick={() => reset({ name: 'search' })} className="flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
          <ArrowLeftIcon size={20} aria-hidden="true" />
        </button> : <span className="flex size-tap shrink-0 items-center justify-center text-ink-3"><MagnifyingGlassIcon size={20} aria-hidden="true" /></span>}
        {step.name === 'task' ? <h2 className="min-w-0 flex-1 text-headline font-semibold">Criar tarefa</h2> : <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={step.name === 'pick-company' ? `Empresa da ${step.purpose === 'task' ? 'tarefa' : 'proposta'}` : 'Buscar telas, empresas e ações'}
          aria-expanded={options.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={options.length ? optionId(selected) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={80}
          placeholder={step.name === 'pick-company' ? `${step.purpose === 'task' ? 'Tarefa' : 'Proposta'} para qual empresa?` : 'Buscar ou perguntar'}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={handleKeyDown}
          className="min-h-tap min-w-0 flex-1 bg-transparent px-1 text-headline text-ink placeholder:text-ink-4 focus-visible:!outline-none"
        />}
        <DarwinButton onOpen={close} />
        <button type="button" aria-label="Fechar busca" onClick={close} className="flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
          <XIcon size={20} aria-hidden="true" />
        </button>
      </div>

      <p role="status" className={status ? 'px-4 pt-3 text-body text-ink-3' : 'sr-only'}>{status}</p>

      {step.name === 'task' ? <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {membersFailed ? <p role="alert" className="text-body text-danger">Não consegui carregar a equipe. Volte e tente de novo.</p>
          : !members ? <p role="status" className="text-body text-ink-3">Carregando…</p>
            : <CrmTaskForm
              titled={false}
              leads={[step.company]}
              members={members}
              currentMemberId={user.id}
              initialLeadId={step.company.id}
              onCancel={() => reset({ name: 'search' })}
              onSaved={() => {
                const { name } = step.company;
                close();
                notify({ message: `Tarefa criada para ${name}.` });
                router.refresh();
              }}
            />}
      </div> : <div id={`${id}-list`} role="listbox" aria-label="Resultados" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {groups.map((group) => <div key={group} role="group" aria-labelledby={`${id}-${group}`}>
          <div id={`${id}-${group}`} role="presentation" className="px-3 pb-1 pt-3 text-caption font-semibold text-ink-3">{group}</div>
          {options.map((option, index) => option.group !== group ? null : <div
            key={option.key}
            id={optionId(index)}
            role="option"
            aria-selected={index === selected}
            // The input keeps the focus; the list is driven from it.
            onMouseDown={(event) => event.preventDefault()}
            onPointerMove={() => setActive(index)}
            onClick={option.run}
            className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-control px-3 py-2 ${index === selected ? 'bg-surface-3' : ''}`}
          >
            <span className={`shrink-0 ${index === selected ? 'text-brand-ink' : 'text-ink-3'}`}><option.Icon size={20} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="block text-body text-ink">{option.label}</span>
              {option.detail ? <span className="block text-caption text-ink-3">{option.detail}</span> : null}
            </span>
          </div>)}
        </div>)}
      </div>}
    </div>
  </dialog>;
}
