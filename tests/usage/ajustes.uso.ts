import type { Page } from '@playwright/test';

import { baseURL } from './support/env';
import { expect, open, test } from './support/fixtures';

const themes = ['dark', 'light'] as const;
const useTheme = (page: Page, theme: 'dark' | 'light') =>
  page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
const variable = (page: Page, name: string) => page.evaluate((property) => getComputedStyle(document.documentElement).getPropertyValue(property).trim(), name);
const canvas = { dark: 'rgb(0, 0, 0)', light: 'rgb(245, 245, 247)' };
const paint = (page: Page) => page.locator('main').first().evaluate((element) => getComputedStyle(element).backgroundColor);

/** Every part of Configurações, with what each role must find there. */
for (const role of ['dono', 'gestor', 'vendedor'] as const) {
  test.describe(`ajustes ${role}`, () => {
    test.use({ persona: `aurora.${role}` });

    for (const theme of themes) {
      test(`todas as partes no modo ${theme}`, async ({ page, capture }) => {
        test.slow();
        await useTheme(page, theme);
        await open(page, '/configuracoes');
        const shot = (name: string) => capture(`ajustes-${role}-${name}-${theme}`, { strict: true });

        await expect(page.getByRole('button', { name: 'Salvar perfil' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Editar foto de perfil' })).toBeVisible();
        await expect(page.getByRole('radiogroup', { name: 'Tema' })).toBeVisible();
        await shot('conta');
        await page.getByRole('button', { name: 'Editar foto de perfil' }).click();
        await expect(page.getByText('Escolher foto')).toBeVisible();

        await page.getByRole('tab', { name: 'Segurança' }).click();
        await page.getByRole('button', { name: 'Alterar senha' }).click();
        await expect(page.getByRole('button', { name: 'Atualizar senha' })).toBeVisible();
        await shot('seguranca');

        await page.getByRole('tab', { name: 'Comercial' }).click();
        const parts = page.getByRole('radiogroup', { name: 'Parte das configurações comerciais' });
        const manages = role !== 'vendedor';
        await expect(parts.getByRole('radio')).toHaveText(manages ? ['Empresa', 'Marca', 'Serviços', 'Mensagens', 'Retorno'] : ['Serviços', 'Retorno']);
        if (manages) {
          await expect(page.getByLabel('Nome da empresa')).toHaveValue('Aurora Climatização');
          await shot('empresa');
          await parts.getByRole('radio', { name: 'Marca' }).click();
          await expect(page.getByRole('button', { name: 'Salvar marca' })).toBeVisible();
          await shot('marca');
          await parts.getByRole('radio', { name: 'Serviços' }).click();
        }
        await expect(page.getByText('Site institucional', { exact: true })).toBeVisible();
        // Who cannot change something reads it, without buttons the server would refuse.
        for (const name of ['Editar Site institucional', 'Arquivar Site institucional', 'Adicionar serviço']) {
          await expect(page.getByRole('button', { name })).toHaveCount(manages ? 1 : 0);
        }
        await shot('servicos');
        await parts.getByRole('radio', { name: 'Retorno' }).click();
        await expect(page.getByLabel('Intervalo do follow-up (dias)')).toHaveCount(manages ? 1 : 0);
        if (!manages) await expect(page.getByText('Follow-up sem data escolhida')).toBeVisible();
        await shot('retorno');

        await page.getByRole('tab', { name: 'Automação' }).click();
        if (manages) await page.getByRole('radio', { name: /Escolher meus nichos/ }).check();
        else await expect(page.getByText('Só o dono ou um gestor muda esta parte.').last()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Salvar automação' })).toHaveCount(manages ? 1 : 0);
        await shot('automacao');
      });
    }
  });
}

test.describe('ajustes continuam salvando', () => {
  test.use({ persona: 'horizonte.dono' });

  test('serviço, prazo, empresa e nicho', async ({ page }) => {
    test.slow();
    await open(page, '/configuracoes');
    await page.getByRole('tab', { name: 'Comercial' }).click();
    const parts = page.getByRole('radiogroup', { name: 'Parte das configurações comerciais' });
    const said = (text: string) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await said('Dados da empresa salvos.');

    await parts.getByRole('radio', { name: 'Serviços' }).click();
    const name = `Consultoria ${Date.now()}`;
    await page.getByLabel('Nome', { exact: true }).fill(name);
    await page.getByLabel('Preço').fill('1.234,50');
    await page.getByLabel('Cobrança').selectOption('MONTHLY');
    await page.getByRole('button', { name: 'Adicionar serviço' }).click();
    await said('Serviço adicionado.');
    await page.getByRole('button', { name: `Editar ${name}` }).click();
    await expect(page.getByLabel('Nome', { exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Salvar serviço' }).click();
    await said('Serviço atualizado.');
    await page.getByRole('button', { name: `Arquivar ${name}` }).click();
    await said('Serviço arquivado.');

    await parts.getByRole('radio', { name: 'Retorno' }).click();
    await page.getByLabel('Intervalo do follow-up (dias)').fill('4');
    await page.getByRole('button', { name: 'Salvar intervalo' }).click();
    await said('Intervalo salvo: 4 dias.');

    await page.getByRole('tab', { name: 'Automação' }).click();
    await page.getByRole('radio', { name: /Escolher meus nichos/ }).check();
    await page.getByLabel('Adicionar nicho (até 10)').fill('escritórios de advocacia');
    await page.getByLabel('Adicionar nicho (até 10)').press('Enter');
    await page.getByRole('button', { name: 'Remover nicho escritórios de advocacia' }).click();
    await page.getByRole('radio', { name: /Sorteio automático/ }).check();
    await page.getByRole('button', { name: 'Salvar automação' }).click();
    await said('Configurações salvas para toda a equipe.');
  });
});

test.describe('entrada no padrão do produto', () => {
  test.use({ persona: null });

  for (const theme of themes) {
    test(`telas de entrada no modo ${theme}`, async ({ page, capture }) => {
      await useTheme(page, theme);
      for (const [screen, url] of [['entrada', '/login'], ['entrada-senha-errada', '/login?error=credentials'], ['entrada-bloqueada', '/login?error=blocked'], ['cadastro', '/cadastro'], ['cadastro-erro', '/cadastro?error=email'], ['convite', '/convite/aurora-convite'], ['convite-invalido', '/convite/nada']] as const) {
        await open(page, url);
        expect(await paint(page)).toBe(canvas[theme]);
        await capture(`${screen}-${theme}`, { strict: true });
      }
    });
  }
});

test.describe('quem já está dentro de uma empresa com cores', () => {
  // The usage seed leaves this company without colours, so give it some and take them back.
  test.use({ persona: 'horizonte.gestor' });

  test('vê a entrada nas cores do produto', async ({ page, capture }) => {
    const chooseColor = async (color: string | null) => {
      await open(page, '/configuracoes');
      await page.getByRole('tab', { name: 'Comercial' }).click();
      await page.getByRole('radio', { name: 'Marca' }).click();
      if (color) await page.getByLabel('Cor principal', { exact: true }).fill(color);
      else await page.getByRole('button', { name: 'Voltar ao padrão' }).click();
      await page.getByRole('button', { name: 'Salvar marca' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Marca salva.' })).toBeVisible();
    };
    await chooseColor('#7c3aed');
    await open(page, '/login');
    expect(await variable(page, '--brand-primary')).toBe('#a7d81a');
    await capture('entrada-com-empresa-colorida');
    await chooseColor(null);
  });
});

test.describe('configuração inicial', () => {
  test.use({ persona: 'nova.gestor' });

  for (const theme of themes) {
    test(`passos no modo ${theme}`, async ({ page, capture }) => {
      await useTheme(page, theme);
      await page.goto('/configurar-empresa');
      test.skip(!page.url().includes('configurar-empresa'), 'A empresa nova já foi configurada nesta execução.');
      expect(await paint(page)).toBe(canvas[theme]);
      const next = page.getByRole('button', { name: /Continuar|Criar empresa/ });
      const shot = (name: string) => capture(`inicial-${name}-${theme}`, { strict: true });
      await next.click();
      await expect(page.getByRole('alert').filter({ hasText: 'Escreva o nome' })).toBeVisible();
      await page.getByLabel('Nome da empresa').fill('Ateliê da Nova');
      await shot('1');
      await next.click();
      await page.getByLabel('Nicho').fill('Confecção');
      await page.getByLabel('O que vocês fazem').fill('Roupas sob medida');
      await shot('2');
      await next.click();
      await page.getByLabel('Tipos de empresa').fill('loja, academia');
      await shot('3');
      await next.click();
      await shot('4');
      await next.click();
      await expect(page.getByText('5 de 5')).toBeVisible();
      await shot('5');
      await page.getByRole('button', { name: 'Voltar' }).click();
      await expect(page.getByText('4 de 5')).toBeVisible();
    });
  }
});

test.describe('endereço inexistente', () => {
  for (const [who, persona] of [['dentro', 'aurora.vendedor'], ['fora', null]] as const) {
    test.describe(who, () => {
      test.use({ persona });

      for (const theme of themes) {
        test(`responde em português no modo ${theme}`, async ({ page, capture }) => {
          await useTheme(page, theme);
          // Without a session, only addresses under a public one get past the sign-in redirect.
          const response = await page.goto(persona ? '/endereco-que-nao-existe' : '/convite/um/endereco');
          expect(response?.status()).toBe(404);
          await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
          await capture(`nao-encontrada-${who}-${theme}`, { strict: true });
          await page.getByRole('link', { name: 'Ir para o início' }).click();
          await expect(page).toHaveURL(persona ? `${baseURL}/` : /\/login$/);
        });
      }
    });
  }
});
