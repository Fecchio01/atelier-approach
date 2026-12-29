import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/brand-logo';

/** Screens before signing in: the product's colours, in the theme of the device. */
export function AuthFrame({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  return <main data-default-brand className="flex min-h-dvh items-center justify-center bg-canvas p-page py-10 text-ink">
    <div className="w-full max-w-[26rem]">
      <BrandLogo className="mb-7 w-[150px]" priority />
      <div className="atelier-route-enter rounded-sheet bg-surface-1 p-6 shadow-raised sm:p-8">
        <p className="text-caption font-semibold text-brand-ink">{eyebrow}</p>
        <h1 className="mt-1 text-largetitle font-bold [overflow-wrap:anywhere]">{title}</h1>
        <p className="mt-2 text-body text-ink-3">{description}</p>
        {children}
      </div>
    </div>
  </main>;
}
