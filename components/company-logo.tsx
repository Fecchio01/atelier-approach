import type { LogoTone } from '@/lib/company-brand';

export type ShellLogo = { url: string; tone: LogoTone; companyName: string };

/** The company's own logo where the product wordmark goes. The plate keeps a one-tone logo visible. */
export function CompanyLogo({ url, tone, companyName, className = 'w-[150px]' }: ShellLogo & { className?: string }) {
  return <span className={`inline-flex min-w-0 shrink-0 flex-col items-start gap-1 ${className}`}>
    {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route, size unknown */}
    <img src={url} alt={companyName} data-logo-tone={tone} className="company-logo h-9 w-auto max-w-full object-contain object-left" />
    <span aria-hidden="true" className="w-full whitespace-nowrap pl-1 text-caption leading-[1.2] text-ink-3">
      Sua operação comercial
    </span>
  </span>;
}
