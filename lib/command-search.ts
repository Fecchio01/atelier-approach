import { normalizeWords } from './crm-search';
import type { ExportKind } from './export-request';
import { canManage } from './roles';

export type Action = {
  id: 'task' | 'proposal' | 'research' | 'darwin' | 'invite' | 'import' | 'export-companies' | 'export-sales' | 'export-report' | 'signout';
  label: string;
  keywords: string;
  /** Actions that only open a screen. */
  href?: string;
  /** Actions that download a spreadsheet, from whatever screen. */
  spreadsheet?: ExportKind;
  managersOnly?: boolean;
};

const actions: Action[] = [
  { id: 'task', label: 'Criar tarefa', keywords: 'nova ação lembrete retorno agendar ligar' },
  { id: 'proposal', label: 'Fazer proposta', keywords: 'orçamento preço pdf serviços comercial' },
  { id: 'research', label: 'Pesquisar empresas novas', keywords: 'pesquisa prospecção encontrar', href: '/pesquisa' },
  { id: 'darwin', label: 'Conversar com o Darwin', keywords: 'perguntar chat ajuda agente' },
  { id: 'invite', label: 'Convidar pessoa para a equipe', keywords: 'convite link vendedor gestor', href: '/equipe', managersOnly: true },
  { id: 'import', label: 'Importar resultados', keywords: 'pdf planilha metas relatórios', href: '/relatorios#importar', managersOnly: true },
  { id: 'export-companies', label: 'Exportar empresas para planilha', keywords: 'baixar excel csv funil clientes', spreadsheet: 'companies' },
  { id: 'export-sales', label: 'Exportar vendas para planilha', keywords: 'baixar excel csv financeiro faturamento', spreadsheet: 'sales' },
  { id: 'export-report', label: 'Exportar relatório para planilha', keywords: 'baixar excel csv período resultados', spreadsheet: 'report' },
  { id: 'signout', label: 'Sair da conta', keywords: 'encerrar sessão logout' }
];

/** Only what this role may do: the server refuses the rest anyway. */
export function actionsFor(role: string | null | undefined) {
  return actions.filter((action) => !action.managersOnly || canManage({ role }));
}

/** Every typed word starts a word of the name or of its other names; accents do not count. */
export function matchesCommand(query: string, command: { label: string; keywords?: string }) {
  const words = ` ${normalizeWords(`${command.label} ${command.keywords ?? ''}`)}`;
  return normalizeWords(query).split(' ').every((word) => words.includes(` ${word}`));
}

type ShortcutEvent = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'defaultPrevented' | 'target'>;

/**
 * ⌘K on Apple, Ctrl K elsewhere. Left alone when something already used the key,
 * and inside rich text, where it inserts links.
 */
export function isSearchShortcut(event: ShortcutEvent, apple: boolean) {
  if (event.key.toLowerCase() !== 'k' || event.altKey || event.shiftKey || event.defaultPrevented) return false;
  if ((event.target as HTMLElement | null)?.isContentEditable) return false;
  return apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}
