import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, test, vi } from 'vitest';

vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return { default: ({ href, children, prefetch: _prefetch, ...props }: React.PropsWithChildren<{ href: string; prefetch?: boolean }>) => createElement('a', { href, ...props }, children) };
});

import NotFound from '../../app/not-found';
import RootError from '../../app/error';
import AppError from '../../app/(app)/error';
import GlobalError from '../../app/global-error';

beforeAll(() => { vi.stubGlobal('React', React); });

describe('unknown address and failure', () => {
  test('an unknown address answers in Portuguese with a way back', () => {
    const markup = renderToStaticMarkup(<NotFound />);
    expect(markup).toContain('Página não encontrada');
    expect(markup).toContain('href="/"');
  });

  for (const [name, Page] of Object.entries({ outside: RootError, inside: AppError, everything: GlobalError })) {
    test(`a failure (${name}) offers to retry and go back, without technical detail`, () => {
      const error = Object.assign(new Error('connection refused at db:5432'), { digest: 'abc123' });
      const markup = renderToStaticMarkup(<Page error={error} reset={() => {}} />);
      expect(markup).toContain('Tentar novamente');
      expect(markup).toContain('href="/"');
      expect(markup).not.toContain('5432');
      expect(markup).not.toContain('abc123');
    });
  }
});
