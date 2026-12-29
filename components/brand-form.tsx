'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import { saveBrandAction } from '@/app/(app)/configuracoes/brand-actions';
import type { LogoTone } from '@/lib/company-brand';
import { BrandFields, defaultBrandDraft, type BrandDraft } from './brand-fields';
import { Button, Card } from './ui';

export function BrandForm({ primary, secondary, logo }: { primary: string; secondary: string | null; logo: { url: string; tone: LogoTone } | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState<BrandDraft>({ primary, secondary });
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const response = await saveBrandAction(draft).catch(() => ({ ok: false, message: 'Não consegui salvar agora. Tente de novo.' }));
    setSaving(false);
    setResult(response);
    if (!response.ok) return;
    // The saved logo now arrives from the server.
    setDraft(({ primary: saved, secondary: accent }) => ({ primary: saved, secondary: accent }));
    router.refresh();
  }

  return <Card className="p-4 sm:p-6">
    <h2 className="text-headline font-semibold text-ink">Cores e logo</h2>
    <p className="mt-1 text-body text-ink-3">Valem para toda a equipe, no sistema e nas propostas.</p>
    <form onSubmit={(event) => void save(event)} noValidate className="mt-4 grid gap-4">
      <BrandFields draft={draft} savedLogo={logo} onChange={(next) => { setResult(null); setDraft(next); }} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Salvando…' : 'Salvar marca'}</Button>
        <Button variant="quiet" onClick={() => { setResult({ ok: true, message: 'Padrão Arvello Approach na prévia. Salve para aplicar.' }); setDraft(defaultBrandDraft); }}>Voltar ao padrão</Button>
        {result ? <p role="status" className={`text-caption ${result.ok ? 'text-ink-2' : 'text-danger'}`}>{result.message}</p> : null}
      </div>
    </form>
  </Card>;
}
