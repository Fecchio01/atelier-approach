'use client';

import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MotionConfig } from 'motion/react';
import { CircleNotchIcon, SignOutIcon } from '@phosphor-icons/react';
import { AppNavigationLink } from './app-navigation-link';
import { appRoutes as routes, MobileNavigation } from './mobile-navigation';
import { ReportPeriodNavigationProvider } from './report-period-navigation-state';
import { BrandLogo } from './brand-logo';
import { CompanyLogo, type ShellLogo } from './company-logo';
import { ProfileAvatar } from './profile-avatar';
import { AgentChat } from './agent-chat';
import { ContactPrompt } from './contact-prompt';
import { DarwinPresenceProvider } from './darwin-presence';
import { ToastProvider } from './ui/toast';
import { followsTheme } from '@/lib/theme';

export function AppShell({ children, user, logo, onSignOut }: { children: React.ReactNode; logo?: ShellLogo | null; user: { name: string; email: string; image?: string | null }; onSignOut: () => Promise<void> }) {
  const pathname = usePathname();
  const [pendingNavigation, setPendingNavigation] = useState<{ href: string; label: string } | null>(null);
  const pendingNavigationRef = useRef<string | null>(null);
  const rememberSearchPosition = (href: string, label: string, event: React.MouseEvent<HTMLAnchorElement>) => {
    if (href.split('?')[0] === '/configuracoes') window.dispatchEvent(new Event('atelier:open-settings'));
    if (pendingNavigationRef.current === href) {
      event.preventDefault();
      return false;
    }
    pendingNavigationRef.current = href;
    if (href.split('?')[0] === '/pesquisa') window.dispatchEvent(new Event('atelier:save-search-scroll'));
    setPendingNavigation({ href, label });
    return true;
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
      <AppNavigationLink href="/" label="Painel" onNavigationStart={rememberSearchPosition} aria-label="Arvello — painel" className="flex min-h-[62px] items-center rounded-control px-2">
        {logo ? <CompanyLogo {...logo} className="w-[148px] xl:w-[150px]" /> : <BrandLogo className="w-[148px] xl:w-[150px]" priority />}
      </AppNavigationLink>
      <nav aria-label="Navegação principal" className="mt-6 grid gap-0.5">
        {routes.map((route) => {
          const active = route.href === '/' ? pathname === '/' : pathname.startsWith(route.href);
          const Icon = route.Icon;
          return <AppNavigationLink key={route.href} href={route.href} label={route.label} onNavigationStart={rememberSearchPosition} scroll={route.href === '/pesquisa' ? false : undefined} aria-current={active ? 'page' : undefined} className={`flex min-h-10 items-center gap-3 rounded-control px-2.5 text-body ${active ? 'bg-surface-3 font-semibold text-ink [&>:first-child]:text-brand-ink' : 'text-ink-2 hover:bg-surface-2 [&>:first-child]:text-ink-3'}`}>
            <Icon size={19} weight={active ? 'fill' : 'regular'} aria-hidden="true" />
            <span>{route.label}</span>
          </AppNavigationLink>;
        })}
      </nav>
      <div className="mt-auto pt-5">
        <AppNavigationLink href="/configuracoes" label="Meu perfil" onNavigationStart={rememberSearchPosition} aria-current={pathname.startsWith('/configuracoes') ? 'page' : undefined} className={`flex items-center gap-2.5 rounded-control p-2 ${pathname.startsWith('/configuracoes') ? 'bg-surface-3' : 'hover:bg-surface-2'}`}>
          <ProfileAvatar name={user.name} src={user.image} className="size-9" />
          <span className="min-w-0"><span className="block truncate text-body font-semibold text-ink">{user.name}</span><span className="block truncate text-caption text-ink-3">Meu perfil</span></span>
        </AppNavigationLink>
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
        <div key={pathname} data-theme-legacy={converted ? undefined : true} className={`atelier-route-enter min-w-0 flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0 ${converted ? '' : 'bg-canvas'}`}>{children}</div>
      </ReportPeriodNavigationProvider>
    </div>
    </main>
    <AgentChat compact={converted} />
    <ContactPrompt account={user.email} />
  </ToastProvider></MotionConfig></DarwinPresenceProvider>;
}
