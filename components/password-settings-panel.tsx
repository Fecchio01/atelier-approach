'use client';

import { useState, type ReactNode } from 'react';

import { Button, Group, Row } from './ui';

export function PasswordSettingsPanel({ children, error, notice, initiallyExpanded = false }: { children: ReactNode; error?: string; notice?: string; initiallyExpanded?: boolean }) {
  const [expanded, setExpanded] = useState(initiallyExpanded);

  return <div className="space-y-4">
    {error ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{error}</p> : null}
    {notice ? <p role="status" className="rounded-card bg-brand-soft px-4 py-3 text-body text-brand-ink">{notice}</p> : null}
    <Group title="Segurança da conta" footer="A senha atual será solicitada antes de salvar uma nova.">
      <Row className="flex-wrap justify-between">
        <span className="text-body text-ink">Senha de acesso</span>
        <Button variant="quiet" aria-expanded={expanded} aria-controls="password-change-form" onClick={() => setExpanded((open) => !open)}>
          {expanded ? 'Cancelar' : 'Alterar senha'}
        </Button>
      </Row>
      <li id="password-change-form" hidden={!expanded} className="border-t border-line p-4">{children}</li>
    </Group>
  </div>;
}
