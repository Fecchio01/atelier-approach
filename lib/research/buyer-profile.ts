import type { ExternalBusiness } from '@/lib/osm';
import { isBigChain } from '@/lib/lead-score';
import { prisma } from '@/lib/db';
import { currentOrganizationId } from '@/lib/tenant';

/*
 * Who this company can sell to, read from what it wrote about itself. National chains buy at
 * headquarters, so Darwin only suggests them to a company that says it sells to chains.
 */
export type SellerDescription = { niche?: string | null; offering?: string | null; audience?: string | null };

// "redes sociais" must not count: most agencies write it.
const SELLS_TO_CHAINS = /\b(grandes redes|grandes empresas|grandes marcas|redes de (restaurantes|lojas|fast ?food|farmacias|supermercados|hoteis|academias)|franquias?|franqueador\w*|multinaciona\w*)\b/;

export function sellsToBigChains(seller: SellerDescription | null | undefined) {
  const text = [seller?.niche, seller?.offering, seller?.audience].filter(Boolean).join(' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return SELLS_TO_CHAINS.test(text);
}

export function forThisSeller<T extends Pick<ExternalBusiness, 'name'>>(businesses: T[], seller: SellerDescription | null | undefined) {
  return sellsToBigChains(seller) ? businesses : businesses.filter(({ name }) => !isBigChain(name));
}

export async function loadSellerDescription(): Promise<SellerDescription | null> {
  return prisma.organization.findUnique({
    where: { id: await currentOrganizationId() }, select: { niche: true, offering: true, audience: true }
  });
}
