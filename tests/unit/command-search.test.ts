import { describe, expect, test } from 'vitest';

import { actionsFor, isSearchShortcut, matchesCommand } from '../../lib/command-search';
import { destinations } from '../../components/destinations';

const found = (query: string) => destinations.filter((item) => matchesCommand(query, item)).map(({ label }) => label);
const press = (keys: Partial<Parameters<typeof isSearchShortcut>[0]>) =>
  ({ key: 'k', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, defaultPrevented: false, target: null, ...keys });

describe('screens and actions found by typing', () => {
  test('accents are not needed and old names still lead to the screen', () => {
    expect(found('relatorio')).toEqual(['Relatórios']);
    expect(found('crm')).toEqual(['Funil']);
    expect(found('empresas')).toContain('Pesquisa');
    expect(found('perfil')).toEqual(['Configurações']);
  });

  test('a company name does not bring up screens', () => {
    expect(found('padaria santa rosa')).toEqual([]);
  });

  test('a seller does not see what the server would refuse', () => {
    const labels = (role: string) => actionsFor(role).map(({ label }) => label);
    expect(labels('SELLER')).toEqual(['Criar tarefa', 'Fazer proposta', 'Pesquisar empresas novas', 'Conversar com o Darwin', 'Exportar empresas para planilha', 'Exportar vendas para planilha', 'Exportar relatório para planilha', 'Sair da conta']);
    for (const role of ['OWNER', 'MANAGER']) expect(labels(role)).toEqual(expect.arrayContaining(['Convidar pessoa para a equipe', 'Importar resultados']));
  });
});

describe('search shortcut', () => {
  test('is ⌘K on Apple and Ctrl K elsewhere', () => {
    expect(isSearchShortcut(press({ metaKey: true }), true)).toBe(true);
    expect(isSearchShortcut(press({ ctrlKey: true }), false)).toBe(true);
    expect(isSearchShortcut(press({ ctrlKey: true, key: 'K' }), false)).toBe(true);
    expect(isSearchShortcut(press({ metaKey: true }), false)).toBe(false);
    // Ctrl K cuts to the end of the line in Apple text fields.
    expect(isSearchShortcut(press({ ctrlKey: true }), true)).toBe(false);
  });

  test('leaves alone other combinations and places that already use it', () => {
    expect(isSearchShortcut(press({}), false)).toBe(false);
    expect(isSearchShortcut(press({ ctrlKey: true, shiftKey: true }), false)).toBe(false);
    expect(isSearchShortcut(press({ ctrlKey: true, defaultPrevented: true }), false)).toBe(false);
    expect(isSearchShortcut(press({ metaKey: true, target: { isContentEditable: true } as unknown as EventTarget }), true)).toBe(false);
  });
});

test('importing results opens the screen that has the importer', () => {
  expect(actionsFor('OWNER').find(({ id }) => id === 'import')?.href).toBe('/relatorios#importar');
});
