'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/lib/auth';
import { brandSchema, saveCompanyBrand } from '@/lib/company-brand';
import { canManage, forbiddenMessage } from '@/lib/roles';

export async function saveBrandAction(input: unknown): Promise<{ ok: boolean; message: string }> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!canManage(user)) return { ok: false, message: forbiddenMessage };
  const parsed = brandSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Confira as cores e a logo: use PNG, JPEG ou WebP de até 300 KB.' };
  try {
    await saveCompanyBrand(parsed.data);
  } catch (error) {
    console.error('Could not save the company brand.', error);
    return { ok: false, message: 'Não consegui salvar agora. Tente de novo.' };
  }
  // The colours live on <html>, so the whole tree is drawn again.
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Marca salva.' };
}
