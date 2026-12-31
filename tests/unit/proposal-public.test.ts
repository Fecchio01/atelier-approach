import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

// The routes anyone on the internet can call, on the real database.
vi.unmock('@/lib/tenant');
const session = vi.hoisted(() => ({ organizationId: null as string | null }));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: async () => session.organizationId ? { id: 'ana', role: 'SELLER' } : null,
  auth: async () => session.organizationId ? { user: { id: 'ana', organizationId: session.organizationId } } : null
}));
vi.mock('next-auth', () => ({ default: () => ({ auth: (handler: unknown) => handler }) }));

import { POST as opened } from '../../app/p/[code]/aberta/route';
import { GET as pdf } from '../../app/p/[code]/pdf/route';
import { DELETE as disable, PATCH as restore, POST as create } from '../../app/api/leads/[id]/proposals/[versionId]/link/route';
import { GET as listVersions } from '../../app/api/leads/[id]/proposals/route';
import middleware from '../../middleware';
import { unscopedPrisma } from '../../lib/db';
import { createProposalVersion, approveProposalVersion } from '../../lib/proposals/service';
import { runAsOrganization } from '../../lib/tenant';

const one = 'public-test-one';
const remove = async () => {
  await unscopedPrisma.lead.deleteMany({ where: { organizationId: one } });
  await unscopedPrisma.serviceCatalogItem.deleteMany({ where: { organizationId: one } });
  await unscopedPrisma.organization.deleteMany({ where: { id: one } });
  await unscopedPrisma.attemptLimit.deleteMany();
};
let serviceId: string;

beforeAll(async () => {
  await remove();
  await unscopedPrisma.organization.create({ data: { id: one, name: 'Aurora Clima', inviteToken: `${one}-invite` } });
  serviceId = (await unscopedPrisma.serviceCatalogItem.create({ data: { organizationId: one, name: 'Site', price: '100.00', billingType: 'ONE_TIME', scope: 'Escopo' } })).id;
});
afterAll(remove);
beforeEach(async () => { session.organizationId = null; await unscopedPrisma.attemptLimit.deleteMany(); });

async function linked() {
  const lead = await unscopedPrisma.lead.create({ data: { organizationId: one, osmId: `public/${Math.random()}`, name: 'Padaria Santa Rosa', stage: 'QUALIFIED' } });
  const versionId = await runAsOrganization(one, async () => {
    const draft = await createProposalVersion({ leadId: lead.id, items: [{ serviceId }] }, 'ana');
    await approveProposalVersion(lead.id, draft.id, 'ana');
    return draft.id;
  });
  const params = { params: Promise.resolve({ id: lead.id, versionId }) };
  return { leadId: lead.id, versionId, params };
}
// The record's routes run with the session's company, which the unit test sets around them.
const asTeam = <T,>(work: () => Promise<T>) => { session.organizationId = one; return runAsOrganization(one, work); };
const request = (path: string, method = 'GET') => new Request(`http://localhost${path}`, { method });
const codeParams = (code: string) => ({ params: Promise.resolve({ code }) });

async function makeLink() {
  const target = await linked();
  const { link } = await (await asTeam(() => create(request('/', 'POST'), target.params))).json();
  session.organizationId = null;
  return { ...target, path: link.path as string, code: (link.path as string).slice(3) };
}

describe('ficha', () => {
  test('sem sessão, ninguém cria, desliga ou religa', async () => {
    const target = await linked();
    for (const handler of [create, disable, restore]) {
      expect((await handler(request('/', 'POST'), target.params)).status).toBe(401);
    }
  });

  test('a lista mostra o link sem o resumo nem o código guardado', async () => {
    const { leadId, path } = await makeLink();
    const body = await (await asTeam(() => listVersions(request('/'), { params: Promise.resolve({ id: leadId }) }))).json();
    expect(body.versions[0].link).toMatchObject({ path, openCount: 0, disabledAt: null });
    expect(JSON.stringify(body)).not.toMatch(/codeHash|sealedCode|links/);
    expect(body).toMatchObject({ companyName: 'Aurora Clima', hasWhatsapp: false });
  });

  test('desligar fecha o endereço na hora e religar o abre', async () => {
    const { params, code } = await makeLink();
    await asTeam(() => disable(request('/', 'DELETE'), params));
    session.organizationId = null;
    expect((await pdf(request(`/p/${code}/pdf`), codeParams(code))).status).toBe(404);
    await asTeam(() => restore(request('/', 'PATCH'), params));
    session.organizationId = null;
    expect((await pdf(request(`/p/${code}/pdf`), codeParams(code))).status).toBe(200);
  });
});

describe('PDF público', () => {
  test('baixa sem sessão, com nome sem ids nem nome do cliente, e não fica guardado', async () => {
    const { code, leadId, versionId } = await makeLink();
    const response = await pdf(request(`/p/${code}/pdf`), codeParams(code));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    const disposition = response.headers.get('content-disposition')!;
    expect(disposition).toContain('Aurora');
    expect(disposition).not.toMatch(new RegExp([one, leadId, versionId, 'Padaria'].join('|')));
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const bytes = Buffer.from(await response.arrayBuffer()).toString('latin1');
    for (const id of [one, leadId, versionId]) expect(bytes).not.toContain(id);
  });

  test('um código inexistente e um desligado respondem exatamente igual', async () => {
    const { params, code } = await makeLink();
    await asTeam(() => disable(request('/', 'DELETE'), params));
    session.organizationId = null;
    const answers = [];
    for (const value of [code, 'A'.repeat(32)]) {
      const response = await pdf(request(`/p/${value}/pdf`), codeParams(value));
      answers.push([response.status, [...response.headers], await response.text()]);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0][2]).not.toMatch(/Aurora|Padaria/);
  });

  test('limita downloads repetidos pela mesma origem', async () => {
    const { code } = await makeLink();
    const statuses: number[] = [];
    for (let count = 0; count < 22; count += 1) statuses.push((await pdf(request(`/p/${code}/pdf`), codeParams(code))).status);
    expect(statuses.slice(0, 15).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  }, 30_000);
});

describe('sinal de abertura', () => {
  const opens = async (versionId: string) => (await unscopedPrisma.proposalLink.findFirstOrThrow({ where: { versionId } })).openCount;

  test('conta o visitante, não a equipe, e não devolve nada', async () => {
    const { code, versionId } = await makeLink();
    session.organizationId = one;
    const team = await opened(request(`/p/${code}/aberta`, 'POST'), codeParams(code));
    expect(await opens(versionId)).toBe(0);
    session.organizationId = null;
    const visitor = await opened(request(`/p/${code}/aberta`, 'POST'), codeParams(code));
    expect(await opens(versionId)).toBe(1);
    const unknown = await opened(request(`/p/${'B'.repeat(32)}/aberta`, 'POST'), codeParams('B'.repeat(32)));
    for (const response of [team, visitor, unknown]) expect([response.status, await response.text()]).toEqual([204, '']);
  });
});

describe('porta de entrada', () => {
  const through = (path: string, method = 'GET') => (middleware as unknown as (request: NextRequest) => Response)(new NextRequest(`http://localhost${path}`, { method }));
  const code = 'a'.repeat(32);

  test('libera só a página, o PDF e o sinal, cada um no seu método', () => {
    for (const [path, method] of [[`/p/${code}`, 'GET'], [`/p/${code}`, 'HEAD'], [`/p/${code}/pdf`, 'GET'], [`/p/${code}/aberta`, 'POST'], ['/p/cortado', 'GET']]) {
      const response = through(path, method);
      expect([path, response.headers.get('x-middleware-next')]).toEqual([path, '1']);
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(response.headers.get('referrer-policy')).toBe('no-referrer');
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.headers.get('x-frame-options')).toBe('DENY');
      expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    }
  });

  test('um envio para a página não passa: nenhuma ação do sistema é chamada por ali', () => {
    expect(through(`/p/${code}`, 'POST').status).toBe(405);
    expect(through(`/p/${code}/aberta`, 'GET').status).toBe(405);
  });

  test('o resto continua pedindo entrada', () => {
    for (const path of ['/p', '/p/', `/p/${code}/outra`, `/p/${code}/pdf/mais`, '/api/leads', '/painel', `/x/p/${code}`]) {
      expect([path, through(path).status]).toEqual([path, 307]);
    }
  });
});
