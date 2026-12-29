import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

// Two real companies on the real database: what one saves, the other must never see.
vi.unmock('@/lib/tenant');
const signedIn = vi.hoisted(() => ({ user: null as null | { id: string; role: string } }));
vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => signedIn.user, auth: async () => null }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

import { getCompanyBrand, saveCompanyBrand } from '../../lib/company-brand';
import { unscopedPrisma } from '../../lib/db';
import { runAsOrganization } from '../../lib/tenant';
import { saveBrandAction } from '../../app/(app)/configuracoes/brand-actions';

const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString('base64')}`;
const dataUrl = (type: string, content: string) => `data:image/${type};base64,${Buffer.from(content).toString('base64')}`;
const one = 'brand-test-one';
const two = 'brand-test-two';
const brandOf = (id: string) => runAsOrganization(id, getCompanyBrand);
const remove = () => unscopedPrisma.organization.deleteMany({ where: { id: { in: [one, two] } } });

beforeAll(async () => {
  await remove();
  for (const id of [one, two]) await unscopedPrisma.organization.create({ data: { id, name: id, inviteToken: `${id}-invite` } });
});
afterAll(remove);

describe('company brand', () => {
  test('a company starts on the default Arvello Approach brand', async () => {
    const brand = await brandOf(one);
    expect(brand).toMatchObject({ companyName: one, isDefault: true, primary: '#a7d81a', secondary: null, logo: null, cssVariables: {} });
  });

  test('each company sees only its own colours and logo', async () => {
    await runAsOrganization(one, () => saveCompanyBrand({ primary: '#1D4ED8', secondary: '#f59e0b', logo: png, logoTone: 'dark' }));
    await runAsOrganization(two, () => saveCompanyBrand({ primary: '#b91c1c', secondary: null }));

    const first = await brandOf(one);
    const second = await brandOf(two);
    expect(first).toMatchObject({ isDefault: false, primary: '#1d4ed8', secondary: '#f59e0b' });
    expect(first.logo).toMatchObject({ contentType: 'image/png', tone: 'dark' });
    expect(first.logo!.url).toBe(`/api/brand/logo/${first.logo!.version}`);
    expect(first.cssVariables['--brand-primary']).toBe('#1d4ed8');
    expect(second).toMatchObject({ primary: '#b91c1c', secondary: null, logo: null });
  });

  test('saving colours keeps the logo, and going back to the default clears everything', async () => {
    await runAsOrganization(one, () => saveCompanyBrand({ primary: '#1d4ed8', secondary: null }));
    expect((await brandOf(one)).logo).not.toBeNull();
    await runAsOrganization(one, () => saveCompanyBrand({ primary: '#a7d81a', secondary: null, logo: null }));
    expect(await brandOf(one)).toMatchObject({ isDefault: true, logo: null });
    const stored = await unscopedPrisma.organization.findUniqueOrThrow({ where: { id: one } });
    expect(stored).toMatchObject({ brandPrimary: null, brandSecondary: null, logo: null, logoTone: null });
  });
});

describe('who may change the brand', () => {
  const asCompanyOne = (input: unknown) => runAsOrganization(one, () => saveBrandAction(input));

  test('a seller is refused on the server and nothing changes', async () => {
    signedIn.user = { id: 'seller', role: 'SELLER' };
    expect(await asCompanyOne({ primary: '#123456', secondary: null })).toMatchObject({ ok: false });
    expect((await brandOf(one)).isDefault).toBe(true);
  });

  for (const role of ['OWNER', 'MANAGER']) {
    test(`${role} may change it`, async () => {
      signedIn.user = { id: role, role };
      expect(await asCompanyOne({ primary: '#123456', secondary: null })).toMatchObject({ ok: true });
      expect((await brandOf(one)).primary).toBe('#123456');
    });
  }

  test('a visitor is sent to sign in', async () => {
    signedIn.user = null;
    await expect(asCompanyOne({ primary: '#123456', secondary: null })).rejects.toThrow('redirect:/login');
  });

  test('only hex colours and real PNG, JPEG or WebP content are accepted', async () => {
    signedIn.user = { id: 'owner', role: 'OWNER' };
    const colours = { primary: '#222222', secondary: null };
    for (const input of [
      { primary: 'red;}</style>', secondary: null },
      { primary: '#222222', secondary: 'url(x)' },
      { ...colours, logo: dataUrl('svg+xml', '<svg onload="alert(1)"/>') },
      { ...colours, logo: dataUrl('png', '<svg onload="alert(1)"/>') },
      { ...colours, logo: 'https://example.com/logo.png' },
      { ...colours, logo: dataUrl('png', `\x89PNG\r\n\x1a\n${'a'.repeat(301 * 1024)}`) },
      { ...colours, logo: png, logoTone: 'sepia' }
    ]) expect(await asCompanyOne(input), JSON.stringify(input).slice(0, 80)).toMatchObject({ ok: false });
    expect((await brandOf(one)).primary).toBe('#123456');
  });
});
