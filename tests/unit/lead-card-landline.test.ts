import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('motion/react', async () => {
  const ReactModule = await import('react');
  return {
    motion: { article: ({ children, className }: { children: React.ReactNode; className?: string }) => ReactModule.createElement('article', { className }, children) },
    useReducedMotion: () => false
  };
});


import { LeadCard } from '../../components/lead-card';
import { scoreBusiness } from '../../lib/lead-score';
import type { ExternalBusiness } from '../../lib/osm';

test('landline has no wa.me link, mobile has', () => {
  const base: ExternalBusiness = { osmId: 'overture/x', name: 'Oficina', category: null, source: 'Overture', phone: '+55 11 3333-4444', website: null, instagram: null, whatsapp: null };
  const landline = renderToStaticMarkup(React.createElement(LeadCard, { business: base, result: scoreBusiness(base) }));
  expect(landline).not.toContain('wa.me/');
  expect(landline).toContain('href="tel:+551133334444"');
  const mob = { ...base, phone: '+55 11 99999-8888' };
  expect(renderToStaticMarkup(React.createElement(LeadCard, { business: mob, result: scoreBusiness(mob) }))).toContain('href="https://wa.me/5511999998888"');
});
