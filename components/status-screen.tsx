import type { ReactNode } from 'react';

/** Unknown address and failure, outside the app frame. Actions always include a way back. */
export function StatusScreen({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children: ReactNode }) {
  return <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas p-page text-center text-ink">
    {icon}
    <h1 className="mt-4 max-w-md text-title font-semibold">{title}</h1>
    <p className="mt-2 max-w-md text-body text-ink-3">{description}</p>
    <div className="mt-6 flex w-full max-w-xs flex-col gap-2 sm:w-auto sm:max-w-none sm:flex-row">{children}</div>
  </main>;
}
