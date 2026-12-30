/*
 * The colours of a proposal on white paper, the same for the PDF and the preview.
 * Pure: derived from the two colours a version keeps.
 */
import { brandPalette, contrast, defaultBrandColor, parseHexColor } from '../brand-colors';

export function proposalColors(company: { primary: string; secondary: string | null }) {
  const primary = parseHexColor(company.primary) ?? defaultBrandColor;
  const secondary = parseHexColor(company.secondary);
  const { light } = brandPalette(primary, secondary ?? primary);
  const soft = '#f5f5f7';
  const ink = '#161618';
  const muted = '#55565c';
  // The header keeps the company's own colour: only its text has to adapt.
  const onBand = contrast(primary, '#000000') >= contrast(primary, '#ffffff') ? '#000000' : '#ffffff';
  return { band: primary, onBand, brandText: light.text, accent: secondary ? light.accent! : light.text, soft, ink, muted, line: '#dcdce1' };
}
