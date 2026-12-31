import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/ssr';

import { buttonClass } from './ui';

export function ReportPdfDownload({ href }: { href: string }) {
  return <a href={href} aria-label="Baixar PDF" className={buttonClass('secondary')}>
    <DownloadSimpleIcon size={17} weight="bold" aria-hidden="true" />Baixar PDF
  </a>;
}
