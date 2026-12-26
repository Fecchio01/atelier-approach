import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('@/lib/tenant', () => ({ currentOrganizationId: async () => 'org' }));

import { forThisSeller } from '@/lib/research/buyer-profile';

const found = ['Burger King', 'Bob’s', "McDonald's", 'Barraca do Loro', 'Raia Azul Pescados'].map((name) => ({ name }));
const names = (offering: string) => forThisSeller(found, { offering }).map(({ name }) => name);

describe('who the company sells to', () => {
  it('leaves national chains out unless the description says the company sells to them', () => {
    expect(names('sistema de pedidos para restaurantes; cuidamos das redes sociais')).toEqual(['Barraca do Loro', 'Raia Azul Pescados']);
    expect(names('uniformes para franquias')).toHaveLength(5);
    expect(names('fornecemos para grandes redes')).toHaveLength(5);
  });
});
