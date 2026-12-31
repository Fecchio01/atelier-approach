'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { GearSixIcon, LockKeyIcon, StorefrontIcon, UserCircleIcon } from '@phosphor-icons/react';
import type { SettingsTab } from '@/lib/settings-tabs';

const tabs = [
  { id: 'account', label: 'Conta', Icon: UserCircleIcon },
  { id: 'security', label: 'Segurança', Icon: LockKeyIcon },
  { id: 'commercial', label: 'Comercial', Icon: StorefrontIcon },
  { id: 'automation', label: 'Automação', Icon: GearSixIcon }
] as const;

export function SettingsTabs({ initialTab = 'account', accountPanel, securityPanel, commercialPanel, automationPanel }: {
  initialTab?: SettingsTab;
  accountPanel: ReactNode;
  securityPanel: ReactNode;
  commercialPanel: ReactNode;
  automationPanel: ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const openSettings = () => setActiveTab('account');
    window.addEventListener('atelier:open-settings', openSettings);
    return () => window.removeEventListener('atelier:open-settings', openSettings);
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    else return;

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setActiveTab(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  }

  const panels: Record<SettingsTab, ReactNode> = {
    account: accountPanel,
    security: securityPanel,
    commercial: commercialPanel,
    automation: automationPanel
  };

  return <div className="min-w-0">
    {/* A toolbar of categories, icon over name, so it never competes with the controls below. */}
    <div role="tablist" aria-label="Categorias de configurações" className="grid grid-cols-[repeat(auto-fit,minmax(4.25rem,1fr))] gap-1 border-b border-line pb-2">
      {tabs.map(({ id, label, Icon }, index) => {
        const selected = activeTab === id;
        return <button
          key={id}
          ref={(element) => { tabRefs.current[index] = element; }}
          id={`settings-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={selected}
          aria-controls={`settings-panel-${id}`}
          tabIndex={selected ? 0 : -1}
          onClick={() => setActiveTab(id)}
          onKeyDown={handleKeyDown}
          className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-control py-2 text-caption ${selected ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-3 hover:bg-surface-1 hover:text-ink'}`}
        >
          <Icon size={22} weight={selected ? 'fill' : 'regular'} aria-hidden="true" className={selected ? 'text-brand-ink' : undefined} />
          {label}
        </button>;
      })}
    </div>
    {tabs.map(({ id, label }) => <section
      key={id}
      id={`settings-panel-${id}`}
      role="tabpanel"
      aria-labelledby={`settings-tab-${id}`}
      tabIndex={0}
      hidden={activeTab !== id}
      className="mt-6 min-w-0"
    >
      <h2 className="sr-only">{label}</h2>
      {panels[id]}
    </section>)}
  </div>;
}
