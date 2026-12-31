import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { KanbanBoard } from '../../components/kanban-board';

describe('CRM funnel scroll structure', () => {
  test('leaves vertical movement to the page: the board only scrolls sideways', () => {
    const markup = renderToStaticMarkup(React.createElement(KanbanBoard, {
      leads: [], services: [], followUpDelayDays: 2
    }));
    const board = markup.match(/<div data-testid="crm-funnel-scroller" role="region" aria-label="Funil" tabindex="0" class="([^"]+)"/);

    expect(board?.[1]).toContain('overflow-x-auto');
    expect(board?.[1]).toContain('@[60rem]:overflow-visible');
    expect(markup).not.toContain('overflow-y-auto');
    expect(markup).not.toContain('max-h-');
  });
});
