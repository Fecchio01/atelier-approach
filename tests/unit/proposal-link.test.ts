import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

// Two real companies on the real database: the public address of one never shows anything of the other.
vi.unmock('@/lib/tenant');

import { unscopedPrisma } from '../../lib/db';
import { createProposalLink, disableProposalLink, openProposalLink, recordOpening, restoreProposalLink, linkOfRecord } from '../../lib/proposals/link';
import { approveProposalVersion, createProposalVersion } from '../../lib/proposals/service';
import { runAsOrganization } from '../../lib/tenant';

const one = 'link-test-one';
const two = 'link-test-two';
const as = <T,>(id: string, work: () => Promise<T>) => runAsOrganization(id, work);
const remove = async () => {
  await unscopedPrisma.lead.deleteMany({ where: { organizationId: { in: [one, two] } } });
  await unscopedPrisma.serviceCatalogItem.deleteMany({ where: { organizationId: { in: [one, two] } } });
  await unscopedPrisma.organization.deleteMany({ where: { id: { in: [one, two] } } });
};

const services: Record<string, string> = {};

beforeAll(async () => {
  await remove();
  for (const [id, name] of [[one, 'Aurora Clima'], [two, 'Horizonte']]) {
    await unscopedPrisma.organization.create({ data: { id, name, inviteToken: `${id}-invite` } });
    services[id] = (await unscopedPrisma.serviceCatalogItem.create({ data: { organizationId: id, name: `Site ${name}`, price: '3500.00', billingType: 'ONE_TIME', scope: 'Escopo' } })).id;
  }
});
afterAll(async () => { vi.useRealTimers(); await remove(); });

async function version(organizationId: string, options: { validUntil?: Date; approve?: boolean; customer?: string } = {}) {
  const lead = await unscopedPrisma.lead.create({ data: { organizationId, osmId: `link/${Math.random()}`, name: options.customer ?? 'Padaria Santa Rosa', stage: 'QUALIFIED' } });
  return as(organizationId, async () => {
    const draft = await createProposalVersion({ leadId: lead.id, items: [{ serviceId: services[organizationId] }], validUntil: options.validUntil }, 'ana');
    if (options.approve !== false) await approveProposalVersion(lead.id, draft.id, 'ana');
    return { leadId: lead.id, versionId: draft.id };
  });
}

const codeOf = (path: string | null) => path!.replace('/p/', '');

beforeEach(() => { vi.useRealTimers(); });

describe('criar o link', () => {
  test('um endereço longo e aleatório, que mostra só aquela versão', async () => {
    const target = await version(one);
    const link = await as(one, () => createProposalLink(target, 'ana'));
    // 24 random bytes in base64url.
    expect(link.path).toMatch(/^\/p\/[A-Za-z0-9_-]{32}$/);
    for (const id of [one, target.leadId, target.versionId]) expect(link.path).not.toContain(id);

    const opened = await openProposalLink(codeOf(link.path));
    expect(opened?.document.customerName).toBe('Padaria Santa Rosa');
    expect(opened?.document.company.name).toBe('Aurora Clima');
    expect(opened?.organizationId).toBe(one);
  });

  test('o código não fica legível no banco', async () => {
    const target = await version(one);
    const link = await as(one, () => createProposalLink(target, 'ana'));
    const row = await unscopedPrisma.proposalLink.findFirstOrThrow({ where: { versionId: target.versionId } });
    expect(JSON.stringify(row)).not.toContain(codeOf(link.path));
    // And the team can still copy it later.
    expect((await as(one, async () => linkOfRecord(row))).path).toBe(link.path);
  });

  test('rascunho não recebe link', async () => {
    const target = await version(one, { approve: false });
    await expect(as(one, () => createProposalLink(target, 'ana'))).rejects.toThrow(/pronta/);
  });

  test('pedir de novo com o link ativo devolve o mesmo; depois de desligar, outro', async () => {
    const target = await version(one);
    const [first, again] = await as(one, () => Promise.all([createProposalLink(target, 'ana'), createProposalLink(target, 'ana')]));
    expect(again.path).toBe(first.path);
    await as(one, () => disableProposalLink(target));
    const next = await as(one, () => createProposalLink(target, 'ana'));
    expect(next.path).not.toBe(first.path);
    expect(await openProposalLink(codeOf(first.path))).toBeNull();
    expect(await openProposalLink(codeOf(next.path))).not.toBeNull();
  });
});

describe('validade', () => {
  test('30 dias quando a proposta não tem validade', async () => {
    const link = await as(one, async () => createProposalLink(await version(one), 'ana'));
    const days = (new Date(link.expiresAt).getTime() - Date.now()) / 864e5;
    expect(days).toBeGreaterThan(29.99);
    expect(days).toBeLessThanOrEqual(30);
  });

  test('o fim do dia de Brasília da validade, quando vem antes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-05T15:00:00Z'));
    // 10h in Brasília on the 10th: valid through the whole day.
    const target = await version(one, { validUntil: new Date('2027-01-10T13:00:00Z') });
    const link = await as(one, () => createProposalLink(target, 'ana'));
    expect(link.expiresAt).toBe('2027-01-11T03:00:00.000Z');
    vi.setSystemTime(new Date('2027-01-11T02:59:00Z'));
    expect(await openProposalLink(codeOf(link.path))).not.toBeNull();
    vi.setSystemTime(new Date('2027-01-11T03:00:00Z'));
    expect(await openProposalLink(codeOf(link.path))).toBeNull();
    await expect(as(one, () => createProposalLink(target, 'ana'))).rejects.toThrow(/validade/);
  });
});

describe('o que não abre', () => {
  test('inexistente, malformado, vencido e desligado respondem igual: nada', async () => {
    const target = await version(one);
    const link = await as(one, () => createProposalLink(target, 'ana'));
    await as(one, () => disableProposalLink(target));
    for (const code of [codeOf(link.path), 'A'.repeat(32), 'curto', '', '../../etc']) {
      expect(await openProposalLink(code)).toBeNull();
    }
  });

  test('desfazer religa o mesmo endereço, a não ser que já exista outro', async () => {
    const target = await version(one);
    const first = await as(one, () => createProposalLink(target, 'ana'));
    await as(one, () => disableProposalLink(target));
    await as(one, () => restoreProposalLink(target));
    expect(await openProposalLink(codeOf(first.path))).not.toBeNull();

    await as(one, () => disableProposalLink(target));
    await as(one, () => createProposalLink(target, 'ana'));
    // The newest link is active: there is nothing to bring back, and the retired one stays retired.
    await as(one, () => restoreProposalLink(target));
    expect(await openProposalLink(codeOf(first.path))).toBeNull();
  });
});

describe('entre empresas', () => {
  test('uma empresa não cria nem desliga o link da outra', async () => {
    const target = await version(one);
    const link = await as(one, () => createProposalLink(target, 'ana'));
    await expect(as(two, () => createProposalLink(target, 'bia'))).rejects.toThrow(/não encontrada/);
    await expect(as(two, () => disableProposalLink(target))).rejects.toThrow(/não encontrada/);
    expect(await openProposalLink(codeOf(link.path))).not.toBeNull();
  });

  test('cada código mostra só a sua empresa', async () => {
    const mine = await version(one, { customer: 'Cliente da Aurora' });
    const theirs = await version(two, { customer: 'Cliente da Horizonte' });
    const [a, b] = [await as(one, () => createProposalLink(mine, 'ana')), await as(two, () => createProposalLink(theirs, 'bia'))];
    const shown = JSON.stringify((await openProposalLink(codeOf(a.path)))!.document);
    expect(shown).not.toMatch(/Horizonte/);
    expect(JSON.stringify((await openProposalLink(codeOf(b.path)))!.document)).not.toMatch(/Aurora/);
  });

  test('um registro de link que aponta para a versão de outra empresa não mostra nada', async () => {
    const mine = await version(one);
    const theirs = await version(two);
    const link = await as(two, () => createProposalLink(theirs, 'bia'));
    await unscopedPrisma.proposalLink.updateMany({ where: { versionId: theirs.versionId }, data: { versionId: mine.versionId } });
    expect(await openProposalLink(codeOf(link.path))).toBeNull();
  });
});

describe('aberturas', () => {
  const row = (versionId: string) => unscopedPrisma.proposalLink.findFirstOrThrow({ where: { versionId } });

  test('primeira, última e quantidade, sem contar recarregamentos seguidos', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-02-01T12:00:00Z'));
    const target = await version(one);
    const code = codeOf((await as(one, () => createProposalLink(target, 'ana'))).path);
    await recordOpening(code, null);
    for (const minutes of ['12:10', '12:35', '13:00']) {
      vi.setSystemTime(new Date(`2027-02-01T${minutes}:00Z`));
      await recordOpening(code, null);
    }
    expect(await row(target.versionId)).toMatchObject({ openCount: 1, firstOpenedAt: new Date('2027-02-01T12:00:00Z'), lastOpenedAt: new Date('2027-02-01T13:00:00Z') });
    vi.setSystemTime(new Date('2027-02-01T18:00:00Z'));
    await recordOpening(code, null);
    expect(await row(target.versionId)).toMatchObject({ openCount: 2, lastOpenedAt: new Date('2027-02-01T18:00:00Z') });
  });

  test('alguém da própria empresa não conta; de outra empresa conta como visitante', async () => {
    const target = await version(one);
    const code = codeOf((await as(one, () => createProposalLink(target, 'ana'))).path);
    await recordOpening(code, one);
    expect(await row(target.versionId)).toMatchObject({ openCount: 0, firstOpenedAt: null });
    await recordOpening(code, two);
    expect(await row(target.versionId)).toMatchObject({ openCount: 1 });
  });

  test('link desligado não registra nada', async () => {
    const target = await version(one);
    const code = codeOf((await as(one, () => createProposalLink(target, 'ana'))).path);
    await as(one, () => disableProposalLink(target));
    await recordOpening(code, null);
    expect(await row(target.versionId)).toMatchObject({ openCount: 0 });
  });
});
