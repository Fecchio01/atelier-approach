import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/brand-logo';

export function AuthFrame({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  return <main className="flex min-h-dvh items-center justify-center bg-[#080c0e] px-5 py-10 text-white" style={{ backgroundImage: 'radial-gradient(circle at 80% 0%, rgba(167,216,26,.12), transparent 45%)' }}>
    <div className="w-full max-w-[440px]">
      <BrandLogo className="mb-7 w-[150px]" priority />
      <div className="atelier-route-enter rounded-2xl border border-[var(--atelier-line)] bg-[var(--atelier-surface)] p-6 shadow-[0_24px_60px_rgba(0,0,0,.35)] sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--atelier-green)]">{eyebrow}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.045em]">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-white/55">{description}</p>
        {children}
      </div>
    </div>
  </main>;
}
