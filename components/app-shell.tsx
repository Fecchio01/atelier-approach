'use client';

import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MotionConfig } from 'motion/react';
import { CaretUpDownIcon, CircleNotchIcon, GearSixIcon, MagnifyingGlassIcon, SignOutIcon } from '@phosphor-icons/react';
import { openAccounts } from './account-actions';
import { AccountSwitcher } from './account-switcher';
import { AppNavigationLink } from './app-navigation-link';
import { MobileNavigation } from './mobile-navigation';
import { destinations, isActive } from './destinations';
import { DarwinButton } from './darwin-button';
import { SearchPalette } from './search-palette';
import { SpreadsheetExport } from './spreadsheet-export';
import { openSearch } from './search-trigger';
import { ReportPeriodNavigationProvider } from './report-period-navigation-state';
import { BrandLogo } from './brand-logo';
import { CompanyLogo, type ShellLogo } from './company-logo';
import { ProfileAvatar } from './profile-avatar';
import { AgentChat } from './agent-chat';
import { ContactPrompt } from './contact-prompt';
import { DarwinPresenceProvider } from './darwin-presence';
import { ToastProvider } from './ui/toast';
import { followsTheme } from '@/lib/theme';

/**
 * Holds the screen while it streams in. Placed straight inside the element, content that is still
 * arriving makes React lose its place when it resumes, and the screen is drawn twice (error 418).
 */
function Screen({ children }: { children: React.ReactNode }) {
  return children;
}

export function AppShell({ children, user, logo, onSignOut }: { children: React.ReactNode; logo?: ShellLogo | null; user: { id?: string; role?: string | null; name: string; email: string; image?: string | null; company?: string }; onSignOut: () => Promise<void> }) {
  const pathname = usePathname();
  const [pendingNavigation, setPendingNavigation] = useState<{ href: string; label: string } | null>(null);
  const pendingNavigationRef = useRef<string | null>(null);
  const router = useRouter();
  const [apple, setApple] = useState<boolean | null>(null);
  useEffect(() => setApple(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  const startNavigation = (href: string, label: string) => {
    if (href.split('?')[0] === '/configuracoes') window.dispatchEvent(new Event('atelier:open-settings'));
    if (pendingNavigationRef.current === href) return false;
    pendingNavigationRef.current = href;
    if (href.split('?')[0] === '/pesquisa') window.dispatchEvent(new Event('atelier:save-search-scroll'));
    setPendingNavigation({ href, label });
    return true;
  };
  const rememberSearchPosition = (href: string, label: string, event: React.MouseEvent<HTMLAnchorElement>) => {
    if (startNavigation(href, label)) return true;
    event.preventDefault();
    return false;
  };
  /** The same as following a menu link, for places that are not links. */
  const navigate = (href: string, label: string) => {
    if (href === `${window.location.pathname}${window.location.search}` || !startNavigation(href, label)) return;
    router.push(href, { scroll: href === '/pesquisa' ? false : undefined });
  };

  // iOS only shows the pressed state (:active) on pages that listen for touches.
  useEffect(() => {
    const listen = () => undefined;
    document.addEventListener('touchstart', listen, { passive: true });
    return () => document.removeEventListener('touchstart', listen);
  }, []);

  useEffect(() => {
    if (pendingNavigation && pendingNavigation.href.split('?')[0] === pathname) {
      pendingNavigationRef.current = null;
      setPendingNavigation(null);
    }
  }, [pathname, pendingNavigation]);

  useEffect(() => {
    const clearPending = () => {
      pendingNavigationRef.current = null;
      setPendingNavigation(null);
    };
    window.addEventListener('atelier:navigation-error', clearPending);
    return () => window.removeEventListener('atelier:navigation-error', clearPending);
  }, []);

    const converted = followsTheme(pathname);

  return <DarwinPresenceProvider><MotionConfig reducedMotion="user"><ToastProvider>
    {pendingNavigation && <div role="status" aria-label="Navegação em andamento" aria-live="polite" className="material-sheet fixed right-4 top-24 z-[60] inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3.5 text-caption font-medium text-ink-2 shadow-float md:right-6 md:top-5">
      <CircleNotchIcon size={15} className="animate-spin text-brand-ink motion-reduce:animate-none" aria-hidden="true" />
      Abrindo {pendingNavigation.label}…
    </div>}
    <main data-atelier-design="apple" aria-busy={Boolean(pendingNavigation)} className="min-h-[100dvh] text-ink md:grid md:grid-cols-[188px_minmax(0,1fr)] xl:grid-cols-[216px_minmax(0,1fr)]">
    <aside className="hidden min-h-[100dvh] flex-col border-r border-line bg-surface-1 px-3 py-5 md:sticky md:top-0 md:flex md:h-[100dvh] md:overflow-y-auto">
      <AppNavigationLink href="/" label="Hoje" onNavigationStart={rememberSearchPosition} aria-label="Arvello — hoje" className="flex min-h-[62px] items-center rounded-control px-2">
        {logo ? <CompanyLogo {...logo} className="w-[148px] xl:w-[150px]" /> : <BrandLogo className="w-[148px] xl:w-[150px]" priority />}
      </AppNavigationLink>
      <div className="mt-5 flex items-center gap-1">
        <button type="button" onClick={(event) => openSearch(event.currentTarget)} aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K" className="flex min-h-tap min-w-0 flex-1 items-center gap-2 rounded-control bg-surface-2 px-2.5 text-body text-ink-3 hover:bg-surface-3 hover:text-ink">
          <MagnifyingGlassIcon size={18} aria-hidden="true" />
          <span>Buscar</span>
          {apple === null ? null : <kbd className="ml-auto whitespace-nowrap font-sans text-caption text-ink-4">{apple ? '⌘K' : 'Ctrl K'}</kbd>}
        </button>
        <DarwinButton />
      </div>
      <nav aria-label="Navegação principal" className="mt-4 grid gap-0.5">
        {(['main', 'manage'] as const).map((group) => <div key={group} className="grid gap-0.5 [&+div]:mt-3 [&+div]:border-t [&+div]:border-line [&+div]:pt-3">
          {destinations.filter((route) => route.group === group).map((route) => {
            const active = isActive(pathname, route.href);
            const Icon = route.Icon;
            return <AppNavigationLink key={route.href} href={route.href} label={route.label} onNavigationStart={rememberSearchPosition} scroll={route.href === '/pesquisa' ? false : undefined} aria-current={active ? 'page' : undefined} className={`flex min-h-10 items-center gap-3 rounded-control px-2.5 text-body ${active ? 'bg-surface-3 font-semibold text-ink [&>:first-child]:text-brand-ink' : 'text-ink-2 hover:bg-surface-2 [&>:first-child]:text-ink-3'}`}>
              <Icon size={19} weight={active ? 'fill' : 'regular'} aria-hidden="true" />
              <span>{route.label}</span>
            </AppNavigationLink>;
          })}
        </div>)}
      </nav>
      <div className="mt-auto pt-5">
        <AppNavigationLink href="/configuracoes" label="Configurações" onNavigationStart={rememberSearchPosition} aria-current={pathname.startsWith('/configuracoes') ? 'page' : undefined} className={`flex min-h-10 items-center gap-3 rounded-control px-2.5 text-body ${pathname.startsWith('/configuracoes') ? 'bg-surface-3 font-semibold text-ink [&>:first-child]:text-brand-ink' : 'text-ink-2 hover:bg-surface-2 [&>:first-child]:text-ink-3'}`}>
          <GearSixIcon size={19} weight={pathname.startsWith('/configuracoes') ? 'fill' : 'regular'} aria-hidden="true" />
          <span>Configurações</span>
        </AppNavigationLink>
        <button type="button" onClick={openAccounts} aria-haspopup="dialog" aria-label={`Contas: ${[user.name, user.company].filter(Boolean).join(', ')}`} className="mt-1 flex w-full items-center gap-2.5 rounded-control p-2 text-left hover:bg-surface-2">
          <ProfileAvatar name={user.name} src={user.image} className="size-9" />
          <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold text-ink">{user.name}</span><span className="block text-caption text-ink-3 [overflow-wrap:anywhere]">{user.company || 'Contas'}</span></span>
          <CaretUpDownIcon size={16} aria-hidden="true" className="shrink-0 text-ink-4" />
        </button>
        <form action={onSignOut}><button type="submit" className="mt-1 flex min-h-9 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-caption text-ink-3 hover:bg-surface-2 hover:text-ink"><SignOutIcon size={17} aria-hidden="true" /> Sair da conta</button></form>
      </div>
    </aside>
    <div data-testid="app-content-canvas" className="atelier-app-canvas flex min-w-0 flex-col">
      <MobileNavigation
        pathname={pathname}
        user={user}
        onSignOut={onSignOut}
        onNavigationStart={rememberSearchPosition}
        brandLogo={logo ? <CompanyLogo {...logo} /> : <BrandLogo className="w-[150px]" priority />}
      />
      <ReportPeriodNavigationProvider>
        {/* Screens not yet on the new colours stay black, whatever the theme. */}
        <div key={pathname} data-theme-legacy={converted ? undefined : true} className={`atelier-route-enter min-w-0 flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0 ${converted ? '' : 'bg-canvas'}`}><Screen>{children}</Screen></div>
      </ReportPeriodNavigationProvider>
    </div>
    </main>
    <SearchPalette user={user} navigate={navigate} onSignOut={onSignOut} />
    <AccountSwitcher from={user.id ?? ''} onNavigationStart={rememberSearchPosition} />
    <AgentChat />
    <ContactPrompt account={user.email} />
    <SpreadsheetExport />
  </ToastProvider></MotionConfig></DarwinPresenceProvider>;
}
