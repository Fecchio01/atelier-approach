import { useId, type ComponentProps, type ReactNode } from 'react';
import { CircleNotchIcon } from '@phosphor-icons/react/dist/ssr';

/*
 * Base components. Examples and rules: docs/design.md.
 * The interactive ones live next to this file: menu, segmented-control, sheet, toast.
 */

const variants = {
  /** One per screen: the thing the person came to do. */
  primary: 'bg-brand text-on-brand hover:bg-brand-hover',
  secondary: 'bg-surface-3 text-ink hover:brightness-110',
  quiet: 'text-brand-ink hover:bg-brand-soft',
  danger: 'bg-danger text-on-danger hover:brightness-110'
} as const;

export type ButtonVariant = keyof typeof variants;

/** For links that look like buttons; everything else should use `Button`. */
export function buttonClass(variant: ButtonVariant = 'secondary', className = '') {
  return `inline-flex min-h-tap items-center justify-center gap-2 rounded-control px-4 text-body font-semibold disabled:pointer-events-none disabled:opacity-45 desk:min-h-9 ${variants[variant]} ${className}`;
}

export function Button({ variant, className = '', type = 'button', ...props }: ComponentProps<'button'> & { variant?: ButtonVariant }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

// 16px on phones: anything smaller makes iOS zoom the page on focus.
export const fieldClass = 'min-h-tap w-full min-w-0 rounded-control border border-transparent bg-surface-2 px-3 text-base text-ink placeholder:text-ink-4 aria-invalid:border-danger contrast-more:border-line desk:min-h-9 md:text-body';

export function Field({ label, hideLabel = false, hint, error, className = '', ...props }: ComponentProps<'input'> & {
  label: string;
  hideLabel?: boolean;
  hint?: ReactNode;
  error?: string;
}) {
  const id = useId();
  const note = error || hint;
  return <div className={`grid min-w-0 gap-1.5 ${className}`}>
    <label htmlFor={id} className={hideLabel ? 'sr-only' : 'text-body font-medium text-ink'}>{label}</label>
    <input id={id} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} className={fieldClass} {...props} />
    {note ? <p id={`${id}-note`} className={`text-caption ${error ? 'text-danger' : 'text-ink-3'}`}>{note}</p> : null}
  </div>;
}

export function TextArea({ label, hint, className = '', ...props }: ComponentProps<'textarea'> & { label: string; hint?: ReactNode }) {
  const id = useId();
  return <div className={`grid min-w-0 gap-1.5 ${className}`}>
    <label htmlFor={id} className="text-body font-medium text-ink">{label}</label>
    <textarea id={id} aria-describedby={hint ? `${id}-note` : undefined} className={`${fieldClass} py-2.5`} {...props} />
    {hint ? <p id={`${id}-note`} className="text-caption text-ink-3">{hint}</p> : null}
  </div>;
}

export function Select({ label, className = '', children, ...props }: ComponentProps<'select'> & { label: string }) {
  const id = useId();
  return <div className={`grid min-w-0 gap-1.5 ${className}`}>
    <label htmlFor={id} className="text-body font-medium text-ink">{label}</label>
    <select id={id} className={fieldClass} {...props}>{children}</select>
  </div>;
}

/** An inset grouped list: title above, explanation below, rows split by hairlines. */
export function Group({ title, footer, children, className = '' }: { title?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return <section aria-labelledby={title ? id : undefined} className={className}>
    {title ? <h2 id={id} className="px-4 pb-2 text-caption font-semibold text-ink-3">{title}</h2> : null}
    <ul className="rounded-card bg-surface-1">{children}</ul>
    {footer ? <div className="px-4 pt-2 text-caption text-ink-3">{footer}</div> : null}
  </section>;
}

export function Row({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <li className="group/row px-4">
    <div className={`flex min-h-14 items-center gap-3 border-t border-line py-2.5 group-first/row:border-t-0 ${className}`}>{children}</div>
  </li>;
}

/** Only for what stands on its own. Never a card inside a card: use a Group. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-card bg-surface-1 shadow-raised ${className}`}>{children}</section>;
}

export { Card as Surface };

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return <div className="flex flex-col items-center px-6 py-12 text-center">
    {icon ? <span aria-hidden="true" className="mb-3 text-ink-4">{icon}</span> : null}
    <p className="text-headline font-semibold text-ink">{title}</p>
    {description ? <p className="mt-1 max-w-sm text-body text-ink-3">{description}</p> : null}
    {action ? <div className="mt-4">{action}</div> : null}
  </div>;
}

export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return <span role="status" className="inline-flex items-center gap-2 text-caption text-ink-3">
    <CircleNotchIcon size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
    {label}
  </span>;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-control bg-surface-2 ${className}`} />;
}

export function PageHeading({ eyebrow, title, description, action, menu }: {
  eyebrow?: string; title: string; description: string; action?: ReactNode;
  /** A single "•••": on a phone it shares the line of the title, on larger screens it closes the heading at the right. */
  menu?: ReactNode;
}) {
  return <header data-testid="page-heading" className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
    <div className={menu ? 'grid max-w-3xl grid-cols-[minmax(0,1fr)_auto] items-center sm:max-w-none sm:flex-1' : 'max-w-3xl'}>
      {eyebrow ? <p className="col-span-2 text-caption font-semibold text-[color:var(--ui-eyebrow)]">{eyebrow}</p> : null}
      <h1 className="mt-1 text-largetitle font-bold text-ink">{title}</h1>
      {menu ? <div className="sm:col-start-2 sm:row-start-3 sm:self-end">{menu}</div> : null}
      <p className="col-span-2 mt-2 text-body text-ink-3 sm:col-span-1 sm:col-start-1">{description}</p>
    </div>
    {action ? <div className="min-w-0 shrink-0">{action}</div> : null}
  </header>;
}
