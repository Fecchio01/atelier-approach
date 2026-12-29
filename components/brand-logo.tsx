import Image from 'next/image';

export function BrandLogo({ className = 'w-[150px]', priority = false }: { className?: string; priority?: boolean }) {
  return <span className={`inline-flex shrink-0 flex-col items-start gap-1 ${className}`}>
    {/* The theme decides which one shows (--ui-logo-* in globals.css). The negative
        margin trims the empty bands of the artwork. */}
    <Image
      src="/brand/arvello_approach_com_nome_transparente.png"
      alt="Arvello Approach"
      width={1600}
      height={600}
      priority={priority}
      unoptimized
      className="-my-[7%] h-auto w-full [display:var(--ui-logo-on-dark)]"
    />
    <Image
      src="/brand/arvello_approach_com_nome_escuro.png"
      alt="Arvello Approach"
      width={1600}
      height={600}
      priority={priority}
      unoptimized
      className="-my-[7%] h-auto w-full [display:var(--ui-logo-on-light)]"
    />
    <span aria-hidden="true" className="w-full whitespace-nowrap pl-1 text-caption leading-[1.2] text-ink-3">
      Sua operação comercial
    </span>
  </span>;
}
