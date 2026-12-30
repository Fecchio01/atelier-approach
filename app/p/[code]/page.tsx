/*
 * The proposal as the customer opens it: the only page of the system anyone on the internet can see.
 * It draws one version and nothing else: no menu, no ids, nothing of the team.
 */
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { cache, type ReactNode } from 'react';
import { ClockIcon, DownloadSimpleIcon, LinkBreakIcon, WhatsappLogoIcon } from '@phosphor-icons/react/dist/ssr';

import { ProposalSheet } from '@/components/proposal-sheet';
import { toWhatsAppHref } from '@/lib/contact-links';
import { proposalColors } from '@/lib/proposals/colors';
import { blockedMessage, goneHint, goneMessage, visitProposalLink } from '@/lib/proposals/public';
import { OpenedSignal } from './opened-signal';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Props = { params: Promise<{ code: string }> };

// The title and the page come from one visit.
const visit = cache(async (code: string) => visitProposalLink(code, await headers()));

/** What a messaging app shows in its preview: who sells, never the customer or the values. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await visit((await params).code);
  const title = result.status === 'open' ? `Proposta de ${result.document.company.name}` : 'Proposta indisponível';
  const description = result.status === 'open' ? 'Toque para ver a proposta.' : goneHint;
  return {
    title,
    description,
    applicationName: null,
    appleWebApp: null,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
    openGraph: { title, description, type: 'website' }
  };
}

export const viewport: Viewport = { themeColor: '#f5f5f7', colorScheme: 'light' };

const ink = '#161618';
const muted = '#55565c';

/** White paper on a light page, whatever theme this browser has for the system. */
function Paper({ children }: { children: ReactNode }) {
  return <main className="flex min-h-dvh flex-col" style={{ background: '#f5f5f7', color: ink, colorScheme: 'light' }}>
    <style>{'html,body{background:#f5f5f7}'}</style>
    {children}
  </main>;
}

function Unavailable({ title, hint, icon }: { title: string; hint?: string; icon: ReactNode }) {
  return <Paper>
    <div className="m-auto grid max-w-sm justify-items-center gap-3 p-page text-center">
      <span style={{ color: muted }}>{icon}</span>
      <h1 className="text-title font-semibold">{title}</h1>
      {hint ? <p className="text-body" style={{ color: muted }}>{hint}</p> : null}
    </div>
  </Paper>;
}

// Side by side on a phone, each label on one line; on a very narrow one they stack.
const action = 'flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-control border px-3 text-body font-semibold';
const wide = `${action} flex-[1_1_13rem]`;
const narrow = `${action} flex-[1_1_8rem]`;

export default async function PublicProposalPage({ params }: Props) {
  const { code } = await params;
  const result = await visit(code);
  if (result.status === 'blocked') return <Unavailable title={blockedMessage} icon={<ClockIcon size={32} aria-hidden="true" />} />;
  if (result.status === 'gone') return <Unavailable title={goneMessage} hint={goneHint} icon={<LinkBreakIcon size={32} aria-hidden="true" />} />;

  const { document, whatsapp } = result;
  const { company } = document;
  const colors = proposalColors(company);
  const chat = toWhatsAppHref(whatsapp);
  // The border keeps a very light brand colour visible against the page.
  const main = { background: colors.band, color: colors.onBand, borderColor: 'rgba(0,0,0,0.16)' };
  const plain = { background: '#ffffff', color: ink, borderColor: '#c9c9cf' };
  return <Paper>
    <div className="mx-auto w-full max-w-xl flex-1 px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-8">
      <h1 className="sr-only">Proposta de {company.name}</h1>
      <ProposalSheet proposal={document} label="Proposta" />
    </div>
    {/* Always within reach of the thumb; the page scrolls under it. */}
    <nav aria-label="Ações da proposta" className="sticky bottom-0 border-t bg-[#f5f5f7]/80 backdrop-blur-xl contrast-more:bg-[#f5f5f7] [@media(prefers-reduced-transparency:reduce)]:bg-[#f5f5f7]" style={{ borderColor: '#dcdce1' }}>
      <div className="mx-auto flex w-full max-w-xl flex-wrap gap-2 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {chat ? <a href={`${chat}?text=${encodeURIComponent('Olá! Estou vendo a proposta e quero conversar.')}`} target="_blank" rel="noreferrer" className={wide} style={main}>
          <WhatsappLogoIcon size={20} weight="fill" aria-hidden="true" /> Chamar no WhatsApp
        </a> : null}
        <a href={`/p/${code}/pdf`} download className={narrow} style={chat ? plain : main}>
          <DownloadSimpleIcon size={20} aria-hidden="true" /> Baixar PDF
        </a>
      </div>
    </nav>
    <OpenedSignal />
  </Paper>;
}
