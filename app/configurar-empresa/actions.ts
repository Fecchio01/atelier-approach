'use server';

import { getCurrentUser } from '@/lib/auth';
import { brandSchema, saveCompanyBrand } from '@/lib/company-brand';
import { companySchema, saveCompanyProfile } from '@/lib/onboarding';

export async function finishOnboarding(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const user = await getCurrentUser();
  if (!user || user.role === 'SELLER') return { ok: false, message: 'Só o dono ou um gestor pode configurar a empresa.' };
  const parsed = companySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Confira os campos: alguma resposta está incompleta.' };
  // Optional: skipped, the company starts on the default brand.
  const chosen = (input as { brand?: unknown }).brand;
  const brand = chosen === undefined ? null : brandSchema.safeParse(chosen);
  if (brand && !brand.success) return { ok: false, message: 'Confira as cores e a logo: use PNG, JPEG ou WebP de até 300 KB.' };
  try {
    if (brand) await saveCompanyBrand(brand.data);
    await saveCompanyProfile(parsed.data, user.id);
  } catch (error) {
    console.error('[onboarding] Could not save the company', error);
    return { ok: false, message: 'Não consegui salvar agora. Tente de novo.' };
  }
  return { ok: true };
}
