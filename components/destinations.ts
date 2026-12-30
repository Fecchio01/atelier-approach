import type { ComponentType } from 'react';
import {
  BuildingsIcon,
  ChartBarIcon,
  ChartLineUpIcon,
  FunnelIcon,
  GearSixIcon,
  SquaresFourIcon,
  SunIcon,
  TargetIcon,
  UsersThreeIcon
} from '@phosphor-icons/react';
import { DarwinAvatar } from './darwin-avatar';

export type Destination = {
  href: string;
  /** The one name of the area, in menus, titles and search. */
  label: string;
  Icon: ComponentType<{ size?: number; weight?: 'regular' | 'fill' | 'bold'; 'aria-hidden'?: 'true' }>;
  /** `main` and `manage` are the two groups of the menu; `account` sits with the person's name. */
  group: 'main' | 'manage' | 'account';
  /** Gets a place in the phone's bottom bar, which holds three besides search and "Mais". */
  bar?: boolean;
  /** Other words people type to find it. */
  keywords?: string;
};

/** Every area of the app. The sidebar, the phone menus and the search all read from here. */
export const destinations: Destination[] = [
  { href: '/', label: 'Hoje', Icon: SunIcon, group: 'main', bar: true, keywords: 'início fila do dia retornos tarefas reuniões o que fazer' },
  { href: '/painel', label: 'Painel', Icon: SquaresFourIcon, group: 'main', keywords: 'dashboard indicadores fechar o dia' },
  { href: '/crm', label: 'Funil', Icon: FunnelIcon, group: 'main', bar: true, keywords: 'crm etapas ações tarefas clientes ativos lixeira' },
  { href: '/pesquisa', label: 'Pesquisa', Icon: BuildingsIcon, group: 'main', bar: true, keywords: 'pesquisar empresas novas prospecção nicho cidade' },
  { href: '/metas', label: 'Metas', Icon: TargetIcon, group: 'main', keywords: 'objetivos importar resultados' },
  { href: '/agentes', label: 'Darwin', Icon: DarwinAvatar as Destination['Icon'], group: 'main', keywords: 'agente pesquisa diária' },
  { href: '/financeiro', label: 'Financeiro', Icon: ChartLineUpIcon, group: 'manage', keywords: 'faturamento vendas mrr receita' },
  { href: '/relatorios', label: 'Relatórios', Icon: ChartBarIcon, group: 'manage', keywords: 'conversão pdf' },
  { href: '/equipe', label: 'Equipe', Icon: UsersThreeIcon, group: 'manage', keywords: 'pessoas convite função' },
  { href: '/configuracoes', label: 'Configurações', Icon: GearSixIcon, group: 'account', keywords: 'meu perfil conta senha tema aparência serviços preços automação' }
];

export function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
