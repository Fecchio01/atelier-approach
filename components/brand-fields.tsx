'use client';

import { useId, useState, type ChangeEvent, type CSSProperties } from 'react';

import { brandPalette, defaultBrandColor, parseHexColor, previewSurfaces } from '@/lib/brand-colors';
import type { LogoTone } from '@/lib/company-brand';
import { logoTone } from '@/lib/logo-tone';
import { Button, buttonClass, fieldClass } from './ui';

export type BrandDraft = {
  primary: string;
  secondary: string | null;
  /** Undefined keeps the saved logo; null removes it. */
  logo?: string | null;
  logoTone?: LogoTone;
};

export const defaultBrandDraft: BrandDraft = { primary: defaultBrandColor, secondary: null, logo: null };

const maxSourceBytes = 8 * 1024 * 1024;
const maxStoredBytes = 300 * 1024;
const formats = 'image/png,image/jpeg,image/webp';

/** Shrinks to a PNG (keeps transparency, and the proposal PDF can embed it). */
async function prepareLogo(file: File) {
  // The server checks the content again; this only answers sooner.
  if (!formats.split(',').includes(file.type)) throw new Error('Use uma imagem PNG, JPEG ou WebP.');
  if (file.size > maxSourceBytes) throw new Error('A imagem original precisa ter até 8 MB.');
  const image = await createImageBitmap(file).catch(() => { throw new Error('Não foi possível abrir essa imagem.'); });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Seu navegador não conseguiu preparar a imagem.');
  for (let scale = Math.min(1, 640 / image.width, 320 / image.height); ; scale *= 0.75) {
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const logo = canvas.toDataURL('image/png');
    if ((logo.length - logo.indexOf(',') - 1) * 0.75 <= maxStoredBytes) {
      return { logo, logoTone: logoTone(context.getImageData(0, 0, canvas.width, canvas.height).data) };
    }
  }
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  // Half-typed codes stay in the box; only a whole one reaches the preview.
  const [typed, setTyped] = useState<string | null>(null);
  return <div className="grid min-w-0 gap-1.5">
    <label htmlFor={id} className="text-body font-medium text-ink">{label}</label>
    <div className="flex items-center gap-2">
      <input type="color" aria-label={`${label}: escolher no seletor`} value={value} onChange={(event) => { setTyped(null); onChange(event.target.value); }} className="size-11 shrink-0 cursor-pointer rounded-control border border-line bg-surface-2 p-1" />
      <input
        id={id}
        value={typed ?? value}
        maxLength={7}
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={typed !== null && !parseHexColor(typed) ? true : undefined}
        onChange={(event) => {
          setTyped(event.target.value);
          const color = parseHexColor(event.target.value.trim());
          if (color) onChange(color);
        }}
        onBlur={() => setTyped(null)}
        className={`${fieldClass} font-mono`}
      />
    </div>
  </div>;
}

const modes = [['dark', 'Preto'], ['light', 'Claro']] as const;

/** A small copy of the interface in both themes, painted with the same variants the server uses. */
function BrandPreview({ draft, logoSrc, tone }: { draft: BrandDraft; logoSrc: string | null; tone: LogoTone }) {
  const palette = brandPalette(draft.primary, draft.secondary);
  return <div className="grid gap-2 sm:grid-cols-2">
    {modes.map(([mode, name]) => {
      const set = palette[mode];
      const [canvas, card, , active] = previewSurfaces[mode];
      const [ink, muted] = mode === 'dark' ? ['#f5f5f7', '#b4b4ba'] : ['#1d1d1f', '#515156'];
      const plate: CSSProperties = mode === 'dark' && tone === 'dark' ? { background: '#ffffff', padding: 4 }
        : mode === 'light' && tone === 'light' ? { background: '#1d1d1f', padding: 4 } : {};
      return <figure key={mode} data-preview={mode} className="min-w-0 rounded-card border border-line p-3" style={{ background: canvas, color: ink }}>
        <figcaption className="text-caption" style={{ color: muted }}>{name}</figcaption>
        <div className="mt-2 flex h-9 items-center">
          {logoSrc
            // eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file
            ? <img src={logoSrc} alt="Prévia da logo" className="h-9 max-w-full rounded-md object-contain object-left" style={plate} />
            : <span className="text-body font-semibold">Arvello <span style={{ color: set.text }}>Approach</span></span>}
        </div>
        <div className="mt-2 rounded-control py-1.5 pl-3 text-body font-semibold" style={{ background: active, color: set.text, boxShadow: set.accent ? `inset 3px 0 ${set.accent}` : undefined }}>Item do menu</div>
        <div className="mt-2 rounded-card p-3" style={{ background: card }}>
          <p className="text-caption font-semibold" style={{ color: set.accent ?? muted }}>Cartão</p>
          <p className="text-body">Padaria Modelo</p>
          <p className="text-caption" style={{ color: set.text }}>Ver proposta</p>
          <span className="mt-2 inline-flex min-h-9 items-center rounded-control px-4 text-body font-semibold" style={{ background: set.fill, color: set.onFill }}>Botão</span>
        </div>
      </figure>;
    })}
  </div>;
}

export function BrandFields({ draft, onChange, savedLogo = null }: {
  draft: BrandDraft;
  onChange: (draft: BrandDraft) => void;
  savedLogo?: { url: string; tone: LogoTone } | null;
}) {
  const [error, setError] = useState('');
  const logoSrc = draft.logo === undefined ? savedLogo?.url ?? null : draft.logo;
  const tone = (draft.logo === undefined ? savedLogo?.tone : draft.logoTone) ?? 'mixed';

  async function chooseLogo(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError('');
    try {
      onChange({ ...draft, ...await prepareLogo(file) });
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Não foi possível preparar essa imagem.');
    }
    input.value = '';
  }

  return <div className="grid min-w-0 gap-4">
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <ColorInput label="Cor principal" value={draft.primary} onChange={(primary) => onChange({ ...draft, primary })} />
      {draft.secondary === null
        ? <div className="flex self-end"><Button variant="quiet" onClick={() => onChange({ ...draft, secondary: draft.primary })}>Adicionar cor secundária</Button></div>
        : <div className="grid gap-1">
          <ColorInput label="Cor secundária" value={draft.secondary} onChange={(secondary) => onChange({ ...draft, secondary })} />
          <Button variant="quiet" className="justify-self-start" onClick={() => onChange({ ...draft, secondary: null })}>Tirar a secundária</Button>
        </div>}
    </div>
    <div className="grid gap-1.5">
      <p className="text-body font-medium text-ink">Logo</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className={buttonClass('secondary', 'cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-brand-ink')}>
          {logoSrc ? 'Trocar a logo' : 'Escolher a logo'}
          <input type="file" accept={formats} aria-label="Arquivo da logo" onChange={(event) => void chooseLogo(event)} className="sr-only" />
        </label>
        {logoSrc ? <Button variant="quiet" onClick={() => onChange({ ...draft, logo: null, logoTone: undefined })}>Remover a logo</Button> : null}
      </div>
      <p className={`text-caption ${error ? 'text-danger' : 'text-ink-3'}`} role={error ? 'alert' : undefined}>{error || 'PNG, JPEG ou WebP. De preferência com fundo transparente.'}</p>
    </div>
    <BrandPreview draft={draft} logoSrc={logoSrc} tone={tone} />
    <p className="text-caption text-ink-3">Se uma cor não der leitura no preto ou no claro, ela é ajustada só onde precisa.</p>
  </div>;
}
