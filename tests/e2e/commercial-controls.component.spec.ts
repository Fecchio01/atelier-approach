import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from '@tailwindcss/postcss';
import { expect, test, type Page } from '@playwright/test';

let script: string;
let css: string;

test.beforeAll(async () => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { CommercialSettingsForm } from './components/commercial-settings-form';
      import { LeadDetailModal } from './components/lead-detail-modal';
      import { KanbanBoard } from './components/kanban-board';
      import { DashboardLifecycleWarnings } from './components/dashboard-lifecycle-warnings';
      const services = [
        { id: 'monthly', name: 'Plano mensal', price: '199.90', billingType: 'MONTHLY', isActive: true },
        { id: 'setup', name: 'Implantação', price: '500.00', billingType: 'ONE_TIME', isActive: true }
      ];
      const lead = { id: 'lead', name: 'Oficina de teste', osmId: 'node/1', stage: 'CONTACTED', stageEnteredAt: '2026-09-01T10:00:00.000Z',
        saleValue: null, mrr: null, phone: null, website: null, instagram: null, whatsapp: null,
        latitude: null, longitude: null, address: null, category: null, activities: [], followUps: [] };
      const mode = new URLSearchParams(window.location.search).get('mode');
      const lifecycleWarnings = ['Oliveira Multimarcas', "Milla's Restaurante", 'Empório Bora Bora'].map((leadName, index) => ({
        leadId: 'warning-' + index, leadName, currentStage: 'Abordado', originStage: 'Abordado',
        discardAt: new Date('2026-10-25T17:00:00.000Z'), daysRemaining: 1, remainingTime: 'Vence em menos de 1 dia'
      }));
      if (mode === 'unloaded-board') Object.assign(lead, { detailsLoaded: false });
      if (mode === 'conversation') Object.assign(lead, { stage: 'IN_CONVERSATION' });
      if (mode === 'won') Object.assign(lead, { stage: 'WON', saleValue: '699.90', mrr: '199.90' });
      if (mode === 'pending') Object.assign(lead, { stage: 'FOLLOW_UP', followUps: [{ id: 'pending', state: 'PENDING', dueDate: '2027-01-10T15:30:00.000Z' }] });
      if (mode === 'reversed') Object.assign(lead, { activities: [{ id: 'reversal', type: 'SALE_REVERSED', actorId: 'member', channel: null, createdAt: '2026-10-05T15:30:00.000Z', note: 'Negócio reaberto para CONTACTED; venda revertida.' }] });
      if (mode === 'authors') Object.assign(lead, { activities: [
        { id: 'known-author', type: 'CONTACT', actorId: 'ana', actorName: 'Ana da equipe', channel: 'PHONE', createdAt: '2026-10-05T15:30:00.000Z', note: 'Contato com autor.' },
        { id: 'missing-author', type: 'CONTACT', actorId: 'missing', actorName: null, channel: null, createdAt: '2026-10-04T15:30:00.000Z', note: 'Contato sem perfil.' },
        { id: 'legacy-author', type: 'CONTACT', actorId: 'legacy', channel: null, createdAt: '2026-10-03T15:30:00.000Z', note: 'Contato legado.' }
      ] });
      if (mode === 'scroll-modal') Object.assign(lead, {
        stage: 'QUALIFIED', followUps: [{ id: 'pending', state: 'PENDING', dueDate: '2026-10-27T15:30:00.000Z' }]
      });
      if (mode === 'scroll-edge') Object.assign(lead, {
        phone: '+5521979429064', address: 'Sepetiba, Rio de Janeiro, RJ, Brasil', category: 'Carpet Cleaning'
      });
      function App() {
        const [open, setOpen] = React.useState(false);
        const [result, setResult] = React.useState('');
      const [boardLeads, setBoardLeads] = React.useState(mode === 'scrollboard'
        ? Array.from({ length: 18 }, (_, index) => ({ ...lead, id: 'lead-' + index, name: 'Oficina ' + index }))
        : [lead]);
        return <main style={{ padding: 20 }}>
          <CommercialSettingsForm services={services} followUpDelayDays={3} />
          {mode === 'lifecycle-warnings' && <DashboardLifecycleWarnings warnings={lifecycleWarnings} />}
          {(mode === 'board' || mode === 'unloaded-board' || mode === 'scrollboard') && <>
            <button onClick={() => setBoardLeads([{ ...lead, stage: 'WON' }])}>Confirmar ganho no servidor</button>
            <button onClick={() => setBoardLeads([{ ...lead, stage: 'CONTACTED' }])}>Receber reabertura externa</button>
            <KanbanBoard leads={boardLeads} services={services} followUpDelayDays={3} />
          </>}
          <button onClick={() => setOpen(true)}>Abrir lead</button>
          <p data-testid="callback-result">{result}</p>
          {open && <LeadDetailModal lead={lead} services={services} followUpDelayDays={3}
            onClose={() => setOpen(false)} onUpdated={(stage) => { setResult(stage); if (stage !== lead.stage) setOpen(false); }}
            onDeleted={(id) => { setResult('deleted:' + id); setOpen(false); }} />}
        </main>;
      }
      createRoot(document.getElementById('root')).render(<App />);
    ` },
    bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.__NEXT_ROUTER_BASEPATH': '""' },
    plugins: [{
      name: 'router-test-boundary',
      setup(builder) {
        builder.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'test-link' }));
        builder.onLoad({ filter: /.*/, namespace: 'test-link' }, () => ({
          contents: 'import React from "react"; export default function Link({ href, children, ...props }) { return React.createElement("a", { href, ...props }, children); }',
          loader: 'js', resolveDir: process.cwd()
        }));
        builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: 'router', namespace: 'test-router' }));
        builder.onLoad({ filter: /.*/, namespace: 'test-router' }, () => ({
          contents: 'const router = { refresh() { document.body.setAttribute("data-board-refreshed", "true"); } }; export function useRouter() { return router; }',
          loader: 'js'
        }));
      }
    }]
  });
  script = bundle.outputFiles[0].text;
  const globals = (await readFile('app/globals.css', 'utf8')).replace('@import "tailwindcss";', '@import "tailwindcss" source(none);\n@source "../../components";');
  css = (await postcss([tailwindcss()]).process(globals, { from: path.resolve('tests/e2e/component-harness.css') })).css;
});

async function openComponents(page: Page, mode = '') {
  const url = `http://commercial.test/${mode ? `?mode=${mode}` : ''}`;
  await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: '<html lang="pt-BR"><body><div id="root"></div></body></html>' }));
  await page.goto(url);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
  await expect(page.getByRole('heading', { name: 'Configurações comerciais' })).toBeVisible();
}

test('keeps the first upcoming discard visible and expands the rest on request', async ({ page }) => {
  await openComponents(page, 'lifecycle-warnings');
  await expect(page.getByText('Oliveira Multimarcas')).toBeVisible();
  await expect(page.getByText("Milla's Restaurante")).toBeHidden();
  await expect(page.getByText('Empório Bora Bora')).toBeHidden();

  await page.getByRole('button', { name: 'Ver mais' }).click();
  await expect(page.getByText("Milla's Restaurante")).toBeVisible();
  await expect(page.getByText('Empório Bora Bora')).toBeVisible();

  await page.getByRole('button', { name: 'Ver menos' }).click();
  await expect(page.getByText("Milla's Restaurante")).toBeHidden();
});

for (const viewport of [{ name: 'desktop', width: 1440, height: 930 }, { name: 'mobile', width: 390, height: 844 }]) {
  test(`scrolling can start anywhere inside the company card on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openComponents(page, 'scroll-modal');
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    const surface = modal.getByTestId('lead-modal-surface');
    const header = modal.locator('header');
    const bounds = await header.boundingBox();
    expect(bounds).not.toBeNull();
    const x = bounds!.x + bounds!.width / 2;
    const y = bounds!.y + bounds!.height / 2;
    if (viewport.name === 'mobile') {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 180 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 400);
    }
    await expect.poll(() => surface.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(header).toHaveCSS('background-color', 'rgb(17, 22, 27)');
  });

  test(`wheel reaches the stage controls in a short company card on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ ...viewport, height: 600 });
    await openComponents(page, 'scroll-edge');
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    const surface = modal.getByTestId('lead-modal-surface');
    const bounds = await surface.boundingBox();
    expect(bounds).not.toBeNull();
    await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height * 0.7);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => surface.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(modal.getByLabel('Mover para etapa')).toBeVisible();
  });

  test(`the company detail content scrolls by gesture on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openComponents(page, 'scroll-modal');
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    const scrollport = modal.getByTestId('lead-modal-surface');
    await expect.poll(() => scrollport.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
    const bounds = await scrollport.boundingBox();
    expect(bounds).not.toBeNull();
    if (viewport.name === 'mobile') {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      const x = bounds!.x + bounds!.width / 2;
      const y = bounds!.y + bounds!.height * 0.75;
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 220 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
      await page.mouse.wheel(0, 500);
    }
    await expect.poll(() => scrollport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  });

  test(`timeline identifies activity authors and missing profiles on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openComponents(page, 'authors');
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    await modal.getByRole('button', { name: 'Histórico', exact: true }).click();
    const timeline = modal.getByRole('list', { name: 'Histórico de atividades' });
    await expect(timeline.getByRole('listitem').filter({ hasText: 'Contato com autor.' })).toContainText('Ana da equipe');
    await expect(timeline.getByRole('listitem').filter({ hasText: 'Contato sem perfil.' })).toContainText('Membro da equipe');
    await expect(timeline.getByRole('listitem').filter({ hasText: 'Contato legado.' })).toContainText('Membro da equipe');
  });

  test(`follow-up interval boundary prevents unusable scheduling on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const saved: number[] = [];
    await page.route('**/api/commercial-settings', async (route) => {
      const { followUpDelayDays } = route.request().postDataJSON();
      saved.push(followUpDelayDays);
      await route.fulfill({ json: { followUpDelayDays } });
    });
    await openComponents(page);
    const input = page.getByLabel('Intervalo do follow-up (dias)');
    await input.fill('3651');
    await page.getByRole('button', { name: 'Salvar intervalo' }).click();
    expect(await input.evaluate((element: HTMLInputElement) => element.validity.rangeOverflow)).toBe(true);
    expect(saved).toEqual([]);
    await input.fill('3650');
    await page.getByRole('button', { name: 'Salvar intervalo' }).click();
    await expect(page.getByRole('status')).toContainText('3650 dias');
    expect(saved).toEqual([3650]);
  });
  test(`board accepts server confirmation and a later external reopening on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/leads/lead', async (route) => {
      await pending;
      await route.fulfill({ json: { lead: { stage: 'WON' } } });
    });
    await openComponents(page, 'board');
    const approached = page.getByRole('region', { name: 'Funil CRM', exact: true }).locator('section[aria-label="Abordado"]');
    const won = page.locator('section[aria-label="Clientes ativos"]');
    const card = page.getByRole('button', { name: 'Abrir detalhes de Oficina de teste' });
    await card.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Venda', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar negócio', exact: true }).click();
    await expect(approached.locator('[data-lead-id="lead"]')).toHaveCount(1);
    release();
    await page.getByRole('tab', { name: /Clientes ativos/ }).click();
    await expect(won.locator('[data-lead-id="lead"]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Confirmar ganho no servidor' }).click();
    await expect(won.locator('[data-lead-id="lead"]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Receber reabertura externa' }).click();
    await page.getByRole('tab', { name: 'Funil' }).click();
    await expect(approached.locator('[data-lead-id="lead"]')).toHaveCount(1);
    await expect(won.locator('[data-lead-id="lead"]')).toHaveCount(0);
    await card.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Venda', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Fechar negócio', exact: true })).toBeVisible();
  });
  test(`catalog edits, validation, archival and delay preserve drafts on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const requests: { url: string; data: Record<string, unknown> }[] = [];
    let failNext = true;
    await page.route('**/api/**', async (route) => {
      const data = route.request().postDataJSON();
      requests.push({ url: route.request().url(), data });
      if (failNext) {
        failNext = false;
        await route.fulfill({ status: 400, json: { error: 'Preço recusado pelo servidor.' } });
      } else if (route.request().url().endsWith('/commercial-settings')) {
        await route.fulfill({ json: { followUpDelayDays: data.followUpDelayDays } });
      } else {
        const base = { id: 'monthly', name: 'Plano corrigido', price: '250.00', billingType: 'MONTHLY', isActive: true };
        await route.fulfill({ json: { service: { ...base, ...data } } });
      }
    });
    await openComponents(page);
    await page.getByRole('button', { name: 'Editar Plano mensal', exact: true }).click();
    await page.getByLabel('Nome do serviço').fill('Plano corrigido');
    await page.getByLabel('Preço', { exact: true }).fill('250.00');
    await page.getByRole('button', { name: 'Salvar serviço', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Preço recusado pelo servidor.');
    await expect(page.getByLabel('Nome do serviço')).toHaveValue('Plano corrigido');
    await expect(page.getByLabel('Preço', { exact: true })).toHaveValue('250.00');
    await page.getByRole('button', { name: 'Salvar serviço', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Serviço atualizado.');
    expect(requests[1].data).toEqual({ name: 'Plano corrigido', price: '250.00', billingType: 'MONTHLY' });
    await page.getByRole('button', { name: 'Arquivar Plano corrigido', exact: true }).click();
    await expect(page.getByText('Arquivado', { exact: true })).toBeVisible();
    expect(requests[2].data).toEqual({ isActive: false });
    await page.getByLabel('Nome do serviço').fill('Serviço novo');
    await page.getByLabel('Preço', { exact: true }).fill('-1');
    await page.getByRole('button', { name: 'Adicionar serviço', exact: true }).click();
    expect(requests).toHaveLength(3);
    expect(await page.getByLabel('Preço', { exact: true }).evaluate((input) => (input as HTMLInputElement).validity.rangeUnderflow)).toBe(true);
    await page.getByLabel('Preço', { exact: true }).fill('75.50');
    await page.getByLabel('Cobrança').selectOption('ONE_TIME');
    await page.getByRole('button', { name: 'Adicionar serviço', exact: true }).click();
    expect(requests[3].url).toBe('http://commercial.test/api/services');
    expect(requests[3].data).toEqual({ name: 'Serviço novo', price: '75.50', billingType: 'ONE_TIME' });
    await page.getByLabel('Intervalo do follow-up (dias)').fill('5');
    await page.getByRole('button', { name: 'Salvar intervalo' }).click();
    await expect(page.getByRole('status')).toHaveText('Intervalo salvo: 5 dias.');
    expect(requests[4].data).toEqual({ followUpDelayDays: 5 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });

  test(`stale stage update from an unloaded board recovers visible controls without resubmitting on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const patches: Record<string, unknown>[] = [];
    const methods: string[] = [];
    let detailReads = 0;
    const loadedLead = {
      id: 'lead', name: 'Oficina de teste', osmId: 'node/1', stage: 'CONTACTED',
      stageEnteredAt: '2026-10-18T11:00:00.000Z', meetingAt: null,
      saleValue: null, mrr: null, phone: null, website: null, instagram: null, whatsapp: null,
      latitude: null, longitude: null, address: null, category: null,
      activities: [], followUps: [], detailsLoaded: true
    };
    await page.route('**/api/leads/lead', async (route) => {
      methods.push(route.request().method());
      if (route.request().method() === 'PATCH') {
        patches.push(route.request().postDataJSON());
        await route.fulfill({ status: 409, json: {
          code: 'STAGE_CONFLICT', currentStage: 'MEETING', currentStageEnteredAt: '2026-10-18T12:00:00.000Z'
        } });
      } else {
        detailReads += 1;
        await route.fulfill({ json: { lead: detailReads === 1 ? loadedLead : {
          ...loadedLead, stage: 'MEETING', stageEnteredAt: '2026-10-18T12:00:00.000Z',
          meetingAt: '2026-10-19T15:00:00.000Z'
        } } });
      }
    });
    await openComponents(page, 'unloaded-board');
    await page.getByRole('button', { name: 'Abrir detalhes de Oficina de teste' }).click();
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    await expect(modal.getByLabel('Mover para etapa')).toHaveValue('CONTACTED');
    expect(detailReads).toBe(1);
    await modal.getByLabel('Mover para etapa').selectOption('PROPOSAL');
    await modal.getByRole('button', { name: 'Salvar alterações', exact: true }).click();
    await expect(modal.getByLabel('Mover para etapa')).toHaveValue('MEETING');
    await expect(modal.getByLabel('Mover para etapa')).toBeVisible();
    await expect(modal.getByRole('alert')).toBeVisible();
    await expect(modal.getByRole('alert')).toContainText(/outra pessoa atualizou/i);
    await expect(modal.getByLabel('Data e hora da reunião')).toBeVisible();
    await expect(modal.getByLabel('Data e hora da reunião')).not.toHaveValue('');
    await expect(modal.getByRole('button', { name: 'Salvar alterações', exact: true })).toBeDisabled();
    expect(patches).toEqual([{
      stage: 'PROPOSAL', expectedStage: 'CONTACTED', expectedStageEnteredAt: '2026-10-18T11:00:00.000Z'
    }]);
    expect(detailReads).toBe(2);
    await expect(page.locator('body')).toHaveAttribute('data-board-refreshed', 'true');
    await expect(modal.getByRole('alert')).toContainText(/outra pessoa atualizou/i);
    expect(methods).toEqual(['GET', 'PATCH', 'GET']);
    expect(patches).toHaveLength(1);
  });

  test(`closing previews totals and preserves selections after API failure on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const bodies: Record<string, unknown>[] = [];
    await page.route('**/api/leads/lead', async (route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill(bodies.length === 1 ? { status: 400, json: { error: 'Serviço indisponível.' } } : { json: { lead: { stage: 'WON' } } });
    });
    await openComponents(page);
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    await expect(modal.getByRole('button', { name: 'Fechar detalhes' })).toBeFocused();
    await expect(modal.getByLabel('Mover para etapa').locator('option[value="WON"]')).toHaveCount(0);
    await expect(modal.getByText('Plano mensal')).toHaveCount(0);
    await modal.getByRole('button', { name: 'Venda', exact: true }).click();
    await expect(modal.getByText('Os valores desta venda ficarão em zero.')).toBeVisible();
    await modal.getByRole('checkbox', { name: /Plano mensal/ }).check();
    await modal.getByRole('checkbox', { name: /Implantação/ }).check();
    await expect(modal.getByLabel('Resumo da venda')).toContainText('R$ 699,90');
    await expect(modal.getByLabel('Resumo da venda')).toContainText('MRR: R$ 199,90');
    await modal.getByRole('button', { name: 'Fechar negócio', exact: true }).click();
    await expect(modal.getByRole('alert')).toHaveText('Serviço indisponível.');
    await expect(modal.getByRole('checkbox', { name: /Plano mensal/ })).toBeChecked();
    await expect(modal.getByRole('checkbox', { name: /Implantação/ })).toBeChecked();
    const surface = await modal.getByTestId('lead-modal-surface').boundingBox();
    expect(surface!.width).toBeLessThanOrEqual(viewport.width);
    expect(surface!.height).toBeLessThanOrEqual(viewport.height);
    await modal.getByRole('button', { name: 'Fechar negócio', exact: true }).click();
    expect(bodies).toEqual([
      { expectedStage: 'CONTACTED', expectedStageEnteredAt: '2026-09-01T10:00:00.000Z', stage: 'WON', serviceItems: [{ id: 'monthly', price: '199.90' }, { id: 'setup', price: '500.00' }] },
      { expectedStage: 'CONTACTED', expectedStageEnteredAt: '2026-09-01T10:00:00.000Z', stage: 'WON', serviceItems: [{ id: 'monthly', price: '199.90' }, { id: 'setup', price: '500.00' }] }
    ]);
    await expect(modal).toHaveCount(0);
    await expect(page.getByTestId('callback-result')).toHaveText('WON');
  });

  test(`manual sale and MRR values are submitted when closing without a catalog service on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    let body: Record<string, unknown> | null = null;
    await page.route('**/api/leads/lead', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ json: { lead: { stage: 'WON' } } });
    });
    await openComponents(page);
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    await modal.getByRole('button', { name: 'Venda', exact: true }).click();
    await modal.getByRole('button', { name: 'Informar valores manualmente' }).click();
    await modal.getByLabel('Valor manual da venda').fill('850');
    await modal.getByLabel('MRR manual').fill('120.50');
    await modal.getByRole('button', { name: 'Fechar negócio', exact: true }).click();
    await expect.poll(() => body).toEqual({ expectedStage: 'CONTACTED', expectedStageEnteredAt: '2026-09-01T10:00:00.000Z', stage: 'WON', saleValue: 850, mrr: 120.5 });
  });

  test(`zero closing, automatic follow-up, discard and return send their contracts on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const requests: { method: string; body: Record<string, unknown> | null }[] = [];
    await page.route('**/api/leads/lead', async (route) => {
      const method = route.request().method();
      const body = method === 'DELETE' ? null : route.request().postDataJSON();
      requests.push({ method, body });
      await route.fulfill({ json: method === 'DELETE' ? {} : { lead: { stage: body.stage } } });
    });
    await openComponents(page, 'conversation');
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    await modal.getByRole('button', { name: 'Venda', exact: true }).click();
    await modal.getByRole('button', { name: 'Fechar negócio', exact: true }).click();
    expect(requests[0].body).toEqual({ expectedStage: 'IN_CONVERSATION', expectedStageEnteredAt: '2026-09-01T10:00:00.000Z', stage: 'WON', serviceItems: [] });
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    await expect(modal.getByLabel('Data do follow-up', { exact: true })).toHaveCount(0);
    await expect(modal.locator('input[type="datetime-local"]')).toHaveCount(0);
    await expect(modal.getByText(/agendado automaticamente em 3 dias/)).toBeVisible();
    await expect(modal.getByText(/Você pode escolher outra data/)).toHaveCount(0);
    await modal.getByRole('button', { name: 'Agendar follow-up', exact: true }).click();
    expect(requests[1].body).toEqual({ expectedStage: 'IN_CONVERSATION', expectedStageEnteredAt: '2026-09-01T10:00:00.000Z', stage: 'FOLLOW_UP' });
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    await modal.getByRole('button', { name: 'Descartar empresa', exact: true }).click();
    const discard = page.getByRole('alertdialog', { name: 'Descartar empresa do funil?' });
    await expect(discard.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await discard.getByRole('button', { name: 'Confirmar descarte' }).click();
    expect(requests[2].body).toEqual({ expectedStage: 'IN_CONVERSATION', expectedStageEnteredAt: '2026-09-01T10:00:00.000Z', stage: 'DISCARDED' });
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    await modal.getByRole('button', { name: 'Devolver para pesquisa', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Devolver empresa para pesquisa?' }).getByRole('button', { name: 'Confirmar devolução' }).click();
    expect(requests[3]).toEqual({ method: 'DELETE', body: null });
    await expect(page.getByTestId('callback-result')).toHaveText('deleted:lead');
  });

  test(`manual financial correction, rescheduling and reversal history stay accessible on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const bodies: Record<string, unknown>[] = [];
    let currentStage = 'WON';
    await page.route('**/api/leads/lead', async (route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill({ json: { lead: { stage: currentStage } } });
    });
    await openComponents(page, 'won');
    const modal = page.getByRole('dialog', { name: 'Oficina de teste' });
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    await modal.getByRole('button', { name: 'Venda', exact: true }).click();
    await expect(modal.getByText(/Negócio ganho/)).toContainText('R$ 699,90');
    await modal.getByLabel('Valor da venda', { exact: true }).fill('850');
    await modal.getByRole('button', { name: 'Salvar valores da venda', exact: true }).click();
    await expect(modal.getByRole('status')).toHaveText('Valores da venda salvos.');
    expect(bodies[0]).toEqual({ saleValue: 850 });
    await expect(modal).toBeVisible();
    currentStage = 'FOLLOW_UP';
    await openComponents(page, 'pending');
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    await expect(modal.getByLabel('Data do follow-up', { exact: true })).toBeVisible();
    await expect(modal.locator('time[datetime="2027-01-10T15:30:00.000Z"]')).toBeVisible();
    await modal.getByRole('button', { name: 'Reagendar follow-up', exact: true }).click();
    await expect(modal.getByRole('alert')).toHaveText('Informe a data e hora do follow-up.');
    expect(bodies).toHaveLength(1);
    await modal.getByLabel('Data do follow-up', { exact: true }).fill('2027-01-20T12:30');
    const expectedDate = await page.evaluate(() => new Date('2027-01-20T12:30').toISOString());
    await modal.getByRole('button', { name: 'Reagendar follow-up', exact: true }).click();
    await expect(page.getByTestId('callback-result')).toHaveText('FOLLOW_UP');
    expect(bodies[1]).toEqual({ followUpAction: 'RESCHEDULE', followUpId: 'pending', followUpAt: expectedDate });
    await modal.getByRole('button', { name: 'Concluir follow-up', exact: true }).click();
    await expect.poll(() => bodies.length).toBe(3);
    expect(bodies[2]).toEqual({ followUpAction: 'COMPLETE', followUpId: 'pending' });
    await modal.getByRole('button', { name: 'Cancelar follow-up', exact: true }).click();
    await expect.poll(() => bodies.length).toBe(4);
    expect(bodies[3]).toEqual({ followUpAction: 'CANCEL', followUpId: 'pending' });
    await openComponents(page, 'reversed');
    await page.getByRole('button', { name: 'Abrir lead' }).click();
    await modal.getByRole('button', { name: 'Histórico', exact: true }).click();
    await expect(modal.getByText('Venda revertida', { exact: true })).toBeVisible();
    await expect(modal.getByText(/Negócio reaberto para Abordado/)).toBeVisible();
    await expect(modal.getByText(/CONTACTED/)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Abrir lead' })).toBeFocused();
  });

  test(`vertical mouse-wheel scrolling works while hovering a funnel card on ${viewport.name}`, async ({ page }) => {
    test.skip(viewport.name === 'mobile', 'The mobile funnel uses the page scroll rather than an inner vertical scrollport.');
    await page.setViewportSize(viewport);
    await openComponents(page, 'scrollboard');
    const scrollport = page.getByTestId('crm-main-funnel-scrollport');
    const card = page.getByRole('button', { name: 'Abrir detalhes de Oficina 0' });
    await expect(scrollport).toBeVisible();
    await page.mouse.move((await card.boundingBox())!.x + 10, (await card.boundingBox())!.y + 10);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => scrollport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  });
}
