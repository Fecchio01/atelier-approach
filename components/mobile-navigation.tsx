'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { MouseEvent } from 'react';
import { AppNavigationLink } from './app-navigation-link';
import {
  BuildingsIcon,
  ChartBarIcon,
  ChartLineUpIcon,
  ChatCircleDotsIcon,
  DotsThreeIcon,
  FunnelIcon,
  SignOutIcon,
  SquaresFourIcon,
  TargetIcon,
  UsersThreeIcon,
  XIcon
} from '@phosphor-icons/react';
import { ProfileAvatar } from './profile-avatar';
import { DarwinAvatar } from './darwin-avatar';
import { followsTheme } from '@/lib/theme';

export const appRoutes = [
  { href: '/', label: 'Painel', Icon: SquaresFourIcon },
  { href: '/financeiro', label: 'Financeiro', Icon: ChartLineUpIcon },
  { href: '/crm', label: 'Funil', Icon: FunnelIcon },
  { href: '/agentes', label: 'Darwin', Icon: DarwinAvatar },
  { href: '/pesquisa', label: 'Empresas', Icon: BuildingsIcon },
  { href: '/metas', label: 'Metas', Icon: TargetIcon },
  { href: '/relatorios', label: 'Relatórios', Icon: ChartBarIcon },
  { href: '/equipe', label: 'Equipe', Icon: UsersThreeIcon }
];

const primaryMobileRoutes = [
  { href: '/', label: 'Painel', Icon: SquaresFourIcon },
  { href: '/pesquisa', label: 'Pesquisar', Icon: BuildingsIcon },
  { href: '/crm', label: 'CRM', Icon: FunnelIcon },
  { href: '/agentes', label: 'Darwin', Icon: DarwinAvatar }
];

const secondaryMobileRoutes = appRoutes.filter((route) =>
  !primaryMobileRoutes.some((primaryRoute) => primaryRoute.href === route.href)
);

const tabClass = (active: boolean) =>
  `flex min-h-tap flex-col items-center justify-center gap-0.5 rounded-[1.25rem] px-0.5 text-caption leading-tight focus-visible:outline-offset-[-2px] ${active ? 'bg-surface-3 font-semibold text-brand-ink' : 'text-ink-3'}`;

function routeIsActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export function MobileNavigation({
  pathname,
  user,
  onSignOut,
  onNavigationStart,
  brandLogo
}: {
  pathname: string;
  user: { name: string; email: string; image?: string | null };
  onSignOut: () => Promise<void>;
  onNavigationStart: (href: string, label: string, event: MouseEvent<HTMLAnchorElement>) => boolean;
  brandLogo: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  function closeDrawer() {
    if (dialogRef.current?.open) dialogRef.current.close();
    setIsOpen(false);
  }

  function openDrawer() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialog.open) return;
    dialog.showModal();
    setIsOpen(true);
  }

  function closeOnNavigate() {
    closeDrawer();
  }

  const isMoreActive = secondaryMobileRoutes.some((route) => routeIsActive(pathname, route.href)) || pathname.startsWith('/configuracoes');

  return <>
    <header className="material-bar sticky top-0 z-30 border-b border-line pt-[env(safe-area-inset-top)] md:hidden">
      <div className="flex min-h-16 items-center justify-between gap-2 px-4 py-2">
        <AppNavigationLink href="/" label="Painel" onNavigationStart={onNavigationStart} className="flex min-w-0 items-center gap-2 rounded-control">
          {brandLogo}
        </AppNavigationLink>
        <span className="flex shrink-0 items-center gap-1">
          {followsTheme(pathname) ? <button type="button" aria-label="Abrir conversa com Darwin" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event('atelier:open-darwin'))} className="flex size-tap items-center justify-center rounded-full text-brand-ink">
            <ChatCircleDotsIcon size={24} aria-hidden="true" />
          </button> : null}
          <AppNavigationLink href="/configuracoes" label="Meu perfil" onNavigationStart={onNavigationStart} aria-label="Meu perfil" className="flex size-tap items-center justify-center rounded-full">
            <ProfileAvatar name={user.name} src={user.image} className="size-9" />
          </AppNavigationLink>
        </span>
      </div>
    </header>

    <nav aria-label="Navegação principal mobile" className="material-bar fixed left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-30 mx-auto max-w-[31rem] rounded-sheet border border-line p-1 shadow-float md:hidden">
      <div className="mx-auto grid min-h-14 grid-cols-5 items-stretch">
        {primaryMobileRoutes.map((route) => {
          const active = routeIsActive(pathname, route.href);
          const Icon = route.Icon;
          return <AppNavigationLink
            key={route.href}
            href={route.href}
            label={route.label}
            onNavigationStart={onNavigationStart}
            scroll={route.href === '/pesquisa' ? false : undefined}
            aria-current={active ? 'page' : undefined}
            className={tabClass(active)}
          >
            <Icon size={22} weight={active ? 'fill' : 'regular'} aria-hidden="true" />
            <span>{route.label}</span>
          </AppNavigationLink>;
        })}
        <button
          type="button"
          aria-label={isOpen ? 'Mais opções, menu aberto' : 'Mais opções'}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls="mobile-navigation-dialog"
          onClick={openDrawer}
          className={tabClass(isMoreActive)}
        >
          <DotsThreeIcon size={22} weight="bold" aria-hidden="true" />
          <span>Mais</span>
        </button>
      </div>
    </nav>

    <dialog
      ref={dialogRef}
      id="mobile-navigation-dialog"
      aria-label="Mais opções de navegação"
      onCancel={(event) => { event.preventDefault(); closeDrawer(); }}
      onClose={() => setIsOpen(false)}
      onClick={(event) => {
        if (!(event.target instanceof Element) || !event.target.closest('[data-mobile-navigation-panel]')) closeDrawer();
      }}
      data-ui="drawer"
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-full max-w-none border-0 bg-transparent p-0 text-ink open:block"
    >
      <div className="flex h-full min-h-0">
        <aside data-mobile-navigation-panel className="material-sheet flex h-full w-[min(20rem,calc(100vw-3.5rem))] min-w-0 flex-col overflow-y-auto rounded-r-sheet px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] shadow-float">
          <div className="flex min-h-12 items-center justify-between gap-2 px-2">
            <AppNavigationLink href="/" label="Painel" onNavigationStart={onNavigationStart} onClick={closeOnNavigate} className="flex min-w-0 items-center gap-2 rounded-control">
              {brandLogo}
            </AppNavigationLink>
            <button type="button" aria-label="Fechar menu" onClick={closeDrawer} className="flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3">
              <XIcon size={21} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Mais opções" className="mt-4 grid gap-0.5">
            {secondaryMobileRoutes.map((route) => {
              const active = routeIsActive(pathname, route.href);
              const Icon = route.Icon;
              return <AppNavigationLink
                key={route.href}
                href={route.href}
                label={route.label}
                onNavigationStart={onNavigationStart}
                scroll={route.href === '/pesquisa' ? false : undefined}
                onClick={closeOnNavigate}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-12 items-center gap-3 rounded-control px-3 text-base ${active ? 'bg-surface-3 font-semibold text-ink [&>:first-child]:text-brand-ink' : 'text-ink-2 [&>:first-child]:text-ink-3'}`}
              >
                <Icon size={21} weight={active ? 'fill' : 'regular'} aria-hidden="true" />
                <span>{route.label}</span>
              </AppNavigationLink>;
            })}
          </nav>

          <div className="mt-auto border-t border-line pt-3">
            <AppNavigationLink href="/configuracoes" label="Meu perfil" onNavigationStart={onNavigationStart} onClick={closeOnNavigate} aria-current={pathname.startsWith('/configuracoes') ? 'page' : undefined} className="flex min-h-14 items-center gap-3 rounded-control px-2 py-2">
              <ProfileAvatar name={user.name} src={user.image} />
              <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold">{user.name}</span><span className="block text-caption text-ink-3 [overflow-wrap:anywhere]">Meu perfil · {user.email}</span></span>
            </AppNavigationLink>
            <form action={onSignOut}>
              <button type="submit" className="mt-1 flex min-h-tap w-full items-center gap-3 rounded-control px-3 text-left text-body text-ink-3">
                <SignOutIcon size={18} weight="regular" aria-hidden="true" />
                Sair da conta
              </button>
            </form>
          </div>
        </aside>
        <div className="min-w-0 flex-1" aria-hidden="true" />
      </div>
    </dialog>
    <style>{`
      #mobile-navigation-dialog {
        opacity: 0;
        transition: opacity var(--atelier-motion-duration) var(--atelier-motion-easing),
          display var(--atelier-motion-duration) allow-discrete,
          overlay var(--atelier-motion-duration) allow-discrete;
      }
      #mobile-navigation-dialog[open] { opacity: 1; }
      #mobile-navigation-dialog::backdrop {
        background: rgba(0, 0, 0, 0);
        transition: background-color var(--atelier-motion-duration) var(--atelier-motion-easing);
      }
      #mobile-navigation-dialog[open]::backdrop { background: var(--ui-scrim, rgba(0, 0, 0, 0.6)); }
      #mobile-navigation-dialog [data-mobile-navigation-panel] {
        transform: translateX(-12px);
        opacity: 0;
        transition: transform var(--atelier-motion-duration) var(--atelier-motion-easing),
          opacity var(--atelier-motion-duration) var(--atelier-motion-easing);
      }
      #mobile-navigation-dialog[open] [data-mobile-navigation-panel] {
        transform: translateX(0);
        opacity: 1;
      }
      @starting-style {
        #mobile-navigation-dialog[open] { opacity: 0; }
        #mobile-navigation-dialog[open]::backdrop { background: rgba(0, 0, 0, 0); }
        #mobile-navigation-dialog[open] [data-mobile-navigation-panel] {
          transform: translateX(-12px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        #mobile-navigation-dialog [data-mobile-navigation-panel] {
          transform: none;
          transition: opacity var(--atelier-motion-duration) ease;
        }
      }
      @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
        #mobile-navigation-dialog[open]::backdrop { background: rgba(0, 0, 0, 0.85); }
      }
    `}</style>
  </>;
}
