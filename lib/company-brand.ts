import { createHash } from 'node:crypto';
import { z } from 'zod';

import { brandCssVariables, brandPalette, defaultBrandColor, parseHexColor, type BrandPalette } from './brand-colors';
import { prisma } from './db';
import { getProfileAvatarImage } from './profile-avatar';
import { currentOrganizationId } from './tenant';

export type LogoTone = 'dark' | 'light' | 'mixed';

export type CompanyBrand = {
  companyName: string;
  isDefault: boolean;
  /** As chosen (or the default green). For painting, use `palette`: those are readable. */
  primary: string;
  secondary: string | null;
  palette: BrandPalette;
  /** For the style attribute of <html>; empty for the default brand. */
  cssVariables: Record<string, string>;
  logo: { url: string; version: string; contentType: string; bytes: Buffer; tone: LogoTone } | null;
};

const color = z.string().regex(/^#[0-9a-f]{6}$/i).transform((value) => value.toLowerCase());

export const brandSchema = z.object({
  primary: color,
  secondary: color.nullable(),
  /** Missing keeps the current logo; null removes it. Content is checked, as for the profile photo. */
  logo: z.string().max(420_000).refine((value) => getProfileAvatarImage(value) !== null).nullable().optional(),
  logoTone: z.enum(['dark', 'light', 'mixed']).optional()
});

export type BrandInput = z.input<typeof brandSchema>;

/**
 * The brand of the current company, ready to use: screens, proposals (PDF and link) and anything
 * sent in its name. Without a session, wrap it in `runAsOrganization`. A logo may be PNG, JPEG or WebP.
 */
export async function getCompanyBrand(): Promise<CompanyBrand> {
  const id = await currentOrganizationId();
  const row = await prisma.organization.findUnique({
    where: { id }, select: { name: true, brandPrimary: true, brandSecondary: true, logo: true, logoTone: true }
  });
  const primary = parseHexColor(row?.brandPrimary) ?? defaultBrandColor;
  const secondary = parseHexColor(row?.brandSecondary);
  const image = row?.logo ? getProfileAvatarImage(row.logo) : null;
  const version = image ? createHash('sha256').update(image.bytes).digest('hex').slice(0, 16) : '';
  const tone = row?.logoTone === 'dark' || row?.logoTone === 'light' ? row.logoTone : 'mixed';
  return {
    companyName: row?.name ?? '',
    isDefault: primary === defaultBrandColor && !secondary,
    primary,
    secondary,
    palette: brandPalette(primary, secondary ?? primary),
    cssVariables: brandCssVariables(primary, secondary),
    logo: image ? { url: `/api/brand/logo/${version}`, version, ...image, tone } : null
  };
}

/** Callers check the role first. The id comes from the session, never from the input. */
export async function saveCompanyBrand(input: BrandInput) {
  const id = await currentOrganizationId();
  const { primary, secondary, logo, logoTone } = brandSchema.parse(input);
  await prisma.organization.update({
    where: { id },
    data: {
      brandPrimary: primary === defaultBrandColor ? null : primary,
      brandSecondary: secondary,
      ...(logo === undefined ? {} : { logo, logoTone: logo ? logoTone ?? 'mixed' : null })
    }
  });
}
