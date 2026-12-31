import { describe, expect, test } from 'vitest';

import { dashboardMenu } from '../../lib/dashboard-menu';

const labels = (state: { closed: boolean; manages: boolean }) => dashboardMenu(state).map(({ label }) => label);

describe('dashboard menu', () => {
  test('lets anyone close the day, and only owners and managers import results', () => {
    expect(labels({ closed: false, manages: false })).toEqual(['Fechar o dia']);
    expect(labels({ closed: false, manages: true })).toEqual(['Fechar o dia', 'Importar resultados (PDF)']);
  });

  test('once closed, offers the report to anyone and reopening only to owners and managers', () => {
    expect(labels({ closed: true, manages: false })).toEqual(['Abrir relatório de hoje']);
    expect(labels({ closed: true, manages: true })).toEqual(['Abrir relatório de hoje', 'Importar resultados (PDF)', 'Reabrir dia']);
  });
});
