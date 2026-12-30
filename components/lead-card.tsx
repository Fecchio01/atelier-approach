'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';

import type { Channel } from '@prisma/client';
import type { ExternalBusiness } from '@/lib/osm';
import type { BusinessScore } from '@/lib/lead-score';
import { displayCompanyName } from '@/lib/display-name';
import { normalizeInstagramProfileUrl } from '@/lib/social-links';
import { googleMapsSearchUrl } from '@/lib/google-maps-url';
import { getCompanyBrandImage } from '@/lib/company-branding';
import { normalizePublishedPhone, phoneToWhatsAppHref, toWhatsAppHref } from '@/lib/contact-links';
import { getDashboardCardMotionProps } from './motion-primitives';
import { contactProps, contactSavedEvent, type ContactSaved } from '@/lib/contact-outcome';
import { Button, buttonClass, fieldClass } from './ui';

type LeadCardProps = {
  business: ExternalBusiness;
  result: BusinessScore;
  /** Where this unit is, when the company shows up more than once. */
  unit?: string;
  onApproached?: (osmId: string, crmHref: string) => void;
  onDiscard?: (osmId: string) => Promise<void>;
};

export function LeadCard({ business, result, unit, onApproached, onDiscard }: LeadCardProps) {
  const router = useRouter();
  const cardRef = useRef<HTMLElement>(null);
  const pendingApproachRequestId = useRef<string | null>(null);
  const [savedCrmHref, setSavedCrmHref] = useState<string | null>(null);
  const [savedCardHeight, setSavedCardHeight] = useState<string>();
  const [approachStatus, setApproachStatus] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion() === true;
  const [isApproaching, setIsApproaching] = useState(false);
  const [channel, setChannel] = useState<Channel>('WHATSAPP');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const whatsappHref = toWhatsAppHref(business.whatsapp);
  const publishedPhone = normalizePublishedPhone(business.phone);
  const phoneAsWhatsAppHref = !whatsappHref ? phoneToWhatsAppHref(publishedPhone) : null;
  const instagramHref = toInstagramHref(business.instagram);
  const websiteHref = toWebsiteHref(business.website);
  const googleMapsHref = googleMapsSearchUrl({ name: business.name, address: business.address, category: business.category, latitude: business.latitude, longitude: business.longitude });
  const displayName = displayCompanyName(business.name);
  const contact = contactProps(displayName, { business: {
    osmId: business.osmId, name: business.name, phone: business.phone, website: business.website, instagram: business.instagram,
    whatsapp: business.whatsapp, address: business.address, category: business.category, latitude: business.latitude, longitude: business.longitude
  } });

  useEffect(() => {
    const answered = (event: Event) => {
      const { leadId, target, undone } = (event as CustomEvent<ContactSaved>).detail;
      if (!('business' in target) || target.business.osmId !== business.osmId) return;
      setSavedCrmHref(undone ? null : `/crm?lead=${encodeURIComponent(leadId)}`);
      setApproachStatus(undone ? null : 'Contato registrado no funil.');
    };
    window.addEventListener(contactSavedEvent, answered);
    return () => window.removeEventListener(contactSavedEvent, answered);
  }, [business.osmId]);
  const fallbackImageUrl = getCompanyBrandImage(displayName);

  async function saveApproach() {
    setError(null);
    setIsSaving(true);
    try {
      const requestId = pendingApproachRequestId.current ?? crypto.randomUUID();
      pendingApproachRequestId.current = requestId;
      const response = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business, channel, requestId })
      });
      const payload = (await response.json()) as { error?: string; href?: string; lead?: { id?: string } };
      let crmHref: string;
      if (response.status === 409 && payload.href) {
        const separator = payload.href.includes('?') ? '&' : '?';
        crmHref = `${payload.href}${separator}notice=duplicate`;
      } else {
        if (!response.ok) throw new Error(payload.error ?? 'Não foi possível salvar a abordagem.');
        crmHref = payload.lead?.id ? `/crm?lead=${encodeURIComponent(payload.lead.id)}` : '/crm';
      }
      // Keep the expanded card's space so saving at the bottom cannot clamp the page scroll.
      setSavedCardHeight(cardRef.current ? getComputedStyle(cardRef.current).height : undefined);
      setSavedCrmHref(crmHref);
      setApproachStatus(response.status === 409 ? 'Esta empresa já está no funil.' : 'Abordagem salva no funil.');
      pendingApproachRequestId.current = null;
      setIsApproaching(false);
      onApproached?.(business.osmId, crmHref);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível salvar a abordagem.');
    } finally {
      setIsSaving(false);
    }
  }

  async function discardProspect() {
    if (!onDiscard) return;
    setDiscardError(null);
    setIsDiscarding(true);
    try {
      await onDiscard(business.osmId);
    } catch (requestError) {
      setDiscardError(requestError instanceof Error ? requestError.message : 'Não foi possível descartar a empresa. Tente novamente.');
    } finally {
      setIsDiscarding(false);
    }
  }

  const channelBadge = whatsappHref || phoneAsWhatsAppHref ? 'WhatsApp' : instagramHref ? 'Instagram disponível' : business.website ? 'Site disponível' : publishedPhone ? 'Telefone publicado' : 'Sem canal direto';

  return (
    <motion.article ref={cardRef} style={{ minHeight: savedCardHeight }} {...getDashboardCardMotionProps(prefersReducedMotion)} className="flex min-w-0 flex-col gap-2.5 rounded-card bg-surface-1 p-4 shadow-raised">
      <div className="flex items-start gap-3">
        {/* External image hosts are not fixed; the local SVG keeps cards polished when photos are missing or fail. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={business.imageUrl || fallbackImageUrl}
          alt={business.imageUrl ? `Foto pública de ${displayName}` : `Identidade visual de ${displayName}`}
          onError={business.imageUrl ? (event) => {
            if (event.currentTarget.dataset.fallbackApplied) return;
            event.currentTarget.dataset.fallbackApplied = 'true';
            event.currentTarget.alt = `Identidade visual de ${displayName}`;
            event.currentTarget.src = fallbackImageUrl;
          } : undefined}
          className="size-12 shrink-0 rounded-control object-cover"
        />
        <div className="min-w-0">
          <h2 className="text-headline font-semibold text-ink [overflow-wrap:anywhere]">{unit ? `${displayName} - ${unit}` : displayName}</h2>
          <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{business.address || 'Endereço não informado'}</p>
        </div>
      </div>
      <p className="text-body text-ink-2"><span className="mr-2 inline-block rounded-full bg-brand-soft px-2 text-caption font-semibold text-ink">{channelBadge}</span>{result.reasons.length ? `Por que oferecer: ${result.reasons.join(', ').toLocaleLowerCase('pt-BR').replace('instagram', 'Instagram')}.` : 'Dados de contato completos.'}</p>

      <div className="flex flex-wrap gap-2">
        {whatsappHref ? <a {...contact} href={whatsappHref} target="_blank" rel="noreferrer" aria-label={`Abrir WhatsApp de ${business.name}`} className={buttonClass('secondary')}>Abrir WhatsApp</a> : null}
        {phoneAsWhatsAppHref ? <a {...contact} href={phoneAsWhatsAppHref} target="_blank" rel="noreferrer" aria-label={`Abrir WhatsApp de ${business.name}`} className={buttonClass('secondary')}>WhatsApp</a> : null}
        {publishedPhone ? <a {...contact} href={`tel:${publishedPhone}`} aria-label={`Ligar para ${business.name}`} className={buttonClass('secondary')}>Ligar</a> : null}
        {instagramHref ? <a href={instagramHref} target="_blank" rel="noreferrer" aria-label={`Abrir Instagram de ${business.name}`} className={buttonClass('secondary')}>Instagram</a> : null}
        {websiteHref ? <a href={websiteHref} target="_blank" rel="noreferrer" aria-label={`Abrir site de ${business.name}`} className={buttonClass('secondary')}>Site</a> : null}
        {googleMapsHref ? <a href={googleMapsHref} target="_blank" rel="noreferrer" aria-label={`Abrir ${business.name} no Google Maps`} className={buttonClass('secondary')}>Abrir no Google Maps</a> : null}
      </div>

      <details className="text-body text-ink-2 [overflow-wrap:anywhere]">
        <summary className="flex min-h-tap cursor-pointer items-center text-caption font-semibold text-ink-3 desk:min-h-9">Ver dados e prioridade</summary>
        <dl className="grid gap-2 pb-2">
          {business.address ? <div><dt className="text-caption text-ink-3">Endereço</dt><dd>{business.address}</dd></div> : null}
          <div><dt className="text-caption text-ink-3">Telefone</dt><dd>{business.phone ? <>{publishedPhone ? <a {...contact} href={`tel:${publishedPhone}`} className={detailLink}>{business.phone}</a> : business.phone}</> : 'Não informado'}{business.phoneSource === 'site oficial verificado' ? <span className="ml-2 text-caption text-brand-ink">Publicado no site oficial verificado</span> : null}</dd></div>
          <div><dt className="text-caption text-ink-3">Site</dt><dd>{websiteHref ? <a href={websiteHref} target="_blank" rel="noreferrer" className={detailLink}>{business.website}</a> : 'Não informado'}</dd></div>
          <div><dt className="text-caption text-ink-3">Instagram</dt><dd>{instagramHref ? <a href={instagramHref} target="_blank" rel="noreferrer" className={detailLink}>{business.instagram}</a> : 'Não informado'}</dd></div>
          <div><dt className="text-caption text-ink-3">WhatsApp</dt><dd>{whatsappHref ? <><a {...contact} href={whatsappHref} target="_blank" rel="noreferrer" className={detailLink}>{business.whatsapp}</a>{business.whatsappSourceUrl ? <a href={business.whatsappSourceUrl} target="_blank" rel="noreferrer" className={detailLink}>Ver página fonte</a> : null}</> : business.siteWhatsapps?.length ? <span className="grid">{business.siteWhatsapps.map(({ label, href }) => <a key={href} {...contact} href={href} target="_blank" rel="noreferrer" className={detailLink}>{label || 'Publicado no site'}: +{new URL(href).pathname.slice(1)}</a>)}</span> : business.phone ? 'Telefone disponível para WhatsApp' : business.whatsapp ? 'Link de WhatsApp indisponível' : 'Não informado'}</dd></div>
          {business.latitude !== undefined && business.longitude !== undefined && business.latitude !== null && business.longitude !== null ? <div><dt className="text-caption text-ink-3">Coordenadas</dt><dd>{business.latitude}, {business.longitude}</dd></div> : null}
          {business.source ? <div><dt className="sr-only">Origem</dt><dd className="text-caption text-ink-3">Fonte: {business.source}</dd></div> : null}
        </dl>
      </details>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        {discardError ? <p role="alert" className="w-full text-caption text-danger">{discardError}</p> : null}
        {onDiscard ? <button type="button" onClick={discardProspect} disabled={isDiscarding} className="min-h-tap justify-self-start rounded-control px-3 text-caption text-ink-3 hover:bg-surface-2 hover:text-danger disabled:opacity-60 desk:min-h-9">{isDiscarding ? 'Descartando…' : 'Descartar empresa'}</button> : null}
        {savedCrmHref || (business.alreadyWorked && business.crmHref) ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-control bg-brand-soft py-1 pl-3 pr-1"><p role={approachStatus ? 'status' : undefined} className="text-body font-medium text-ink">{approachStatus ?? 'Já trabalhada no funil'}</p><Button variant="quiet" onClick={() => router.push(savedCrmHref ?? business.crmHref!)}>Abrir no funil</Button></div>
        ) : isApproaching ? (
          <div className="grid w-full gap-2">
            <label className="grid gap-1 text-caption font-semibold text-ink-3">
              Canal
              <select aria-label="Canal" value={channel} onChange={(event) => setChannel(event.target.value as Channel)} className={`${fieldClass} font-normal`}>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="PHONE">Telefone</option>
                <option value="EMAIL">E-mail</option>
                <option value="INSTAGRAM">Instagram</option>
                <option value="IN_PERSON">Presencial</option>
                <option value="OTHER">Outro</option>
              </select>
            </label>
            {error ? <p role="alert" className="text-caption text-danger">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={saveApproach} disabled={isSaving}>{isSaving ? 'Salvando…' : 'Salvar abordagem'}</Button>
              <Button onClick={() => { setIsApproaching(false); setError(null); }} disabled={isSaving}>Cancelar abordagem</Button>
            </div>
          </div>
        ) : <Button onClick={() => setIsApproaching(true)}>Marcar como abordada</Button>}
      </div>
    </motion.article>
  );
}

const detailLink = 'flex min-h-tap items-center break-all underline underline-offset-2 hover:text-ink md:min-h-6';

function toInstagramHref(value: string | null | undefined) {
  return normalizeInstagramProfileUrl(value);
}

function toWebsiteHref(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}
