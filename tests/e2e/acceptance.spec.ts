import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { e2eCredentials } from './credentials';

async function signIn(page: import('@playwright/test').Page, credentials: Pick<typeof e2eCredentials, 'email' | 'password'> = e2eCredentials) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(credentials.email);
  await page.getByLabel('Senha').fill(credentials.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect.poll(async () => (await page.context().cookies()).some((cookie) => cookie.name.endsWith('authjs.session-token'))).toBe(true);
  await page.goto('/');
  await expect(page).toHaveURL('http://127.0.0.1:3001/');
}

test('accumulates, deduplicates and reorders progressive search batches', async ({ page }) => {
  const searchId = 'batch / 1?';
  let continuationUrl = '';
  await page.route('**/api/search**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('searchId')) {
      continuationUrl = route.request().url();
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          businesses: [
            { osmId: 'node/first', name: 'Primeira empresa atualizada', phone: null, website: null, instagram: null, whatsapp: '+55 11 99999-0000' },
            { osmId: 'node/second', name: 'Segunda empresa', phone: null, website: null, instagram: '@segunda', whatsapp: '+55 11 98888-0000' }
          ],
          searchId,
          hasMore: false
        })
      });
      return;
    }

    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        businesses: [{ osmId: 'node/first', name: 'Primeira empresa', phone: null, website: null, instagram: null }],
        searchId,
        hasMore: true
      })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Região / estado').selectOption('São Paulo, SP');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(page.getByText('1 prospect novo, em ordem de prioridade.')).toBeVisible();

  await page.getByRole('button', { name: 'Carregar mais empresas' }).click();
  await expect(page.getByRole('button', { name: 'Buscando mais empresas…' })).toBeVisible();
  await expect(page.getByText('2 prospects novos, em ordem de prioridade.')).toBeVisible();

  expect(continuationUrl).toContain('searchId=batch%20%2F%201%3F');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Segunda empresa', 'Primeira empresa atualizada']);
  await expect(page.getByRole('button', { name: 'Marcar como abordada' })).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Abrir WhatsApp de Segunda empresa' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir Instagram de Segunda empresa' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir Segunda empresa no Google Maps' })).toBeVisible();
});

test('ignores a delayed continuation after a newer search starts', async ({ page }) => {
  let initialRequests = 0;
  let releaseContinuation: () => void = () => undefined;
  let markContinuationStarted: () => void = () => undefined;
  let markContinuationFinished: () => void = () => undefined;
  const continuationMayFinish = new Promise<void>((resolve) => { releaseContinuation = resolve; });
  const continuationStarted = new Promise<void>((resolve) => { markContinuationStarted = resolve; });
  const continuationFinished = new Promise<void>((resolve) => { markContinuationFinished = resolve; });

  await page.route('**/api/search**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('searchId') === 'old-search') {
      markContinuationStarted();
      await continuationMayFinish;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          businesses: [{ osmId: 'node/stale', name: 'Empresa atrasada', phone: null, website: null, instagram: null }],
          searchId: 'old-search',
          hasMore: false
        })
      });
      markContinuationFinished();
      return;
    }

    initialRequests += 1;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(initialRequests === 1
        ? {
            businesses: [{ osmId: 'node/old', name: 'Empresa da busca antiga', phone: null, website: null, instagram: null }],
            searchId: 'old-search',
            hasMore: true
          }
        : {
            businesses: [{ osmId: 'node/new', name: 'Empresa da busca nova', phone: null, website: null, instagram: null }],
            searchId: 'new-search',
            hasMore: false
          })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(page.getByText('Empresa da busca antiga')).toBeVisible();

  await page.getByRole('button', { name: 'Carregar mais empresas' }).click();
  await continuationStarted;
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(page.getByText('Empresa da busca nova')).toBeVisible();

  releaseContinuation();
  await continuationFinished;
  await expect(page.getByText('Empresa atrasada')).not.toBeVisible();
  await expect(page.getByText('Empresa da busca nova')).toBeVisible();
  await expect(page.getByText('1 prospect novo, em ordem de prioridade.')).toBeVisible();
});

test('asks for a new search when the progressive search session expires', async ({ page }) => {
  await page.route('**/api/search**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('searchId')) {
      await route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: 'Sessão expirada.' }) });
      return;
    }
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ businesses: [], searchId: 'expired-batch', hasMore: true })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await page.getByRole('button', { name: 'Carregar mais empresas' }).click();

  await expect(page.locator('p[role="alert"]')).toHaveText('Esta pesquisa expirou. Faça uma nova pesquisa para continuar.');
  await expect(page.getByRole('button', { name: 'Carregar mais empresas' })).not.toBeVisible();
});

test('communicates an unavailable OpenStreetMap search accessibly', async ({ page }) => {
  await page.route('**/api/search**', async (route) => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'A pesquisa está indisponível no momento. Tente novamente em alguns instantes.' })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Nicho').fill('marcenaria');
  await page.getByLabel('Região').fill('Campinas, SP');
  await page.getByRole('button', { name: 'Pesquisar' }).click();

  await expect(page.locator('p[role="alert"]')).toHaveText('A pesquisa está indisponível no momento. Tente novamente em alguns instantes.');
  await expect(page.getByText('Nenhum novo prospect encontrado para esta busca.')).not.toBeVisible();
});

test('renders missing external contact data and helpful empty-search guidance', async ({ page }) => {
  await page.route('**/api/search**', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ businesses: [{ osmId: 'node/missing-contacts', name: 'Sem contatos', phone: null, website: null, instagram: null }], searchId: 'missing-contacts', hasMore: false })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Nicho').fill('marcenaria');
  await page.getByLabel('Região').fill('Campinas, SP');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(page.getByText('Não informado')).toHaveCount(3);
});

test('suggests refinements when a successful search returns no companies', async ({ page }) => {
  await page.route('**/api/search**', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ businesses: [], searchId: 'empty-search', hasMore: false }) });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Nicho').fill('marcenaria');
  await page.getByLabel('Região').fill('Campinas, SP');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(page.getByText('Tente ampliar o raio (até 50 km) ou usar outro termo e categoria.')).toBeVisible();
});

test('clears successful-empty guidance when a retry fails', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/search**', async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ businesses: [], searchId: 'empty-retry', hasMore: false }) });
      return;
    }
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'A pesquisa está indisponível no momento.' }) });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Nicho').fill('marcenaria');
  await page.getByLabel('Região').fill('Campinas, SP');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(page.getByText('Tente ampliar o raio (até 50 km) ou usar outro termo e categoria.')).toBeVisible();

  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText('A pesquisa está indisponível no momento.');
  await expect(page.getByText('Tente ampliar o raio (até 50 km) ou usar outro termo e categoria.')).not.toBeVisible();
});

test('lets two members share an overdue follow-up and close it with revenue values', async ({ page, browser }) => {
  const suffix = randomUUID();
  const businessName = `Oficina compartilhada ${suffix.slice(0, 8)}`;
  await page.route('**/api/search**', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ businesses: [{ osmId: `node/acceptance-${suffix}`, name: businessName, phone: null, website: null, instagram: null }], searchId: `shared-${suffix}`, hasMore: false })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Região / estado').selectOption('São Paulo, SP');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await page.getByRole('button', { name: 'Marcar como abordada' }).click();
  await page.getByRole('button', { name: 'Salvar abordagem' }).click();

  const card = page.getByRole('button', { name: `Abrir detalhes de ${businessName}` });
  await card.click();
  const lead = page.getByRole('dialog', { name: businessName });
  await lead.getByRole('button', { name: 'Fechar negócio' }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText('Informe o valor da venda e o MRR para fechar o negócio.');
  await lead.getByLabel('Data do follow-up').fill(new Date(Date.now() - 86_400_000).toISOString().slice(0, 16));
  await lead.getByRole('button', { name: 'Agendar follow-up' }).click();
  await expect(lead.getByText('Retorno vencido')).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Follow-ups', exact: true })).toBeVisible();
  await expect(page.getByText(businessName)).toBeVisible();
  const revenue = page.locator('article').filter({ has: page.getByText('Receita vendida') }).locator('p').nth(1);
  const mrr = page.locator('article').filter({ has: page.getByText('MRR') }).locator('p').nth(1);
  const revenueBeforeClosing = await revenue.innerText();
  const mrrBeforeClosing = await mrr.innerText();

  const secondPage = await browser.newPage();
  await signIn(secondPage, e2eCredentials.secondary);
  await secondPage.goto('/crm');
  await expect(secondPage.getByText(businessName)).toBeVisible();
  await secondPage.close();

  await page.goto('/crm');
  await card.click();
  await lead.getByLabel('Valor da venda').fill('1500');
  await lead.getByLabel('MRR').fill('300');
  await lead.getByRole('button', { name: 'Fechar negócio' }).click();
  await expect(lead.getByLabel('Mover para')).toHaveValue('WON');
  await page.goto('/');
  await expect(revenue).not.toHaveText(revenueBeforeClosing);
  await expect(mrr).not.toHaveText(mrrBeforeClosing);
});

test('takes a duplicate approach to its existing CRM record with a clear notice', async ({ page }) => {
  await page.route('**/api/search**', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        businesses: [{ osmId: 'node/acceptance-duplicate', name: 'Empresa duplicada', phone: null, website: null, instagram: null }],
        searchId: 'duplicate-search',
        hasMore: false
      })
    });
  });
  await page.route('**/api/leads', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Esta empresa já está no funil.', href: '/crm?lead=acceptance-duplicate' })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Nicho').fill('marcenaria');
  await page.getByLabel('Região').fill('Campinas, SP');
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await page.getByRole('button', { name: 'Marcar como abordada' }).click();
  await page.getByRole('button', { name: 'Salvar abordagem' }).click();

  await expect(page).toHaveURL(/\/crm\?lead=acceptance-duplicate/);
  await expect(page.locator('p[role="alert"]')).toHaveText('Esta empresa já está no funil.');
});

test('keeps the operational dashboard usable on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page);

  await expect(page.getByRole('heading', { name: 'Visão operacional' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Follow-ups vencidos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pesquisa' })).toBeVisible();
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).resolves.toBeTruthy();
});

test('keeps primary navigation available away from the dashboard', async ({ page }) => {
  await signIn(page);
  await page.goto('/pesquisa');

  await expect(page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Painel' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Funil' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Pesquisa' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Metas' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Relatórios' })).toBeVisible();
});

test('sends the agreed research filters and shows retained OSM company fields', async ({ page }) => {
  let searchUrl = '';
  await page.route('**/api/search**', async (route) => {
    searchUrl = route.request().url();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        businesses: [{
          osmId: 'node/filtered-company',
          name: 'Oficina com dados completos',
          phone: '+55 19 99999-0000',
          website: 'https://oficina.example',
          instagram: '@oficina',
          whatsapp: '+55 19 98888-0000',
          address: 'Rua das Flores, 45, Campinas',
          category: 'car_repair',
          latitude: -22.9,
          longitude: -47.06,
          lastSyncedAt: '2026-09-12T10:00:00Z',
          alreadyWorked: true,
          crmHref: '/crm?lead=worked'
        }],
        searchId: 'filtered-search',
        hasMore: false
      })
    });
  });

  await signIn(page);
  await page.goto('/pesquisa');
  await page.getByLabel('Nicho').fill('oficina mecânica');
  await page.getByLabel('Região').fill('Campinas, SP');
  await page.getByLabel('Somente com telefone').check();
  await page.getByLabel('Com site ou Instagram').check();
  await page.getByLabel('Prioridade mínima').selectOption('15');
  await page.getByLabel('Prioridade máxima').selectOption('50');
  await page.getByLabel('Mostrar empresas já trabalhadas').check();
  await page.getByRole('button', { name: 'Pesquisar' }).click();

  expect(searchUrl).toContain('phoneOnly=true');
  expect(searchUrl).toContain('digitalPresence=true');
  expect(searchUrl).toContain('minScore=15');
  expect(searchUrl).toContain('maxScore=50');
  expect(searchUrl).toContain('includeWorked=true');
  await expect(page.getByText('Rua das Flores, 45, Campinas')).toBeVisible();
  await expect(page.getByText('car_repair')).toBeVisible();
  await expect(page.getByText('+55 19 98888-0000')).toBeVisible();
  await expect(page.getByText('Já trabalhada no CRM')).toBeVisible();
});
