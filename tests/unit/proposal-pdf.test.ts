import { describe, expect, test } from 'vitest';

import { contrast } from '../../lib/brand-colors';
import { proposalColors } from '../../lib/proposals/colors';
import type { ProposalDocument } from '../../lib/proposals/document';
import { renderProposalPdf } from '../../lib/proposals/pdf';

const sample: ProposalDocument = {
  company: { name: 'Aurora Climatização', primary: '#1d4ed8', secondary: null, logo: null, logoTone: 'mixed' },
  customerName: 'Padaria Santa Rosa',
  version: 2,
  status: 'APPROVED',
  issuedAt: '2026-12-29T15:00:00.000Z',
  validUntil: '2027-01-14T02:59:00.000Z',
  deliveryTime: '15 dias',
  notes: 'Pagamento em duas vezes.\nPrimeira parcela na aprovação.',
  items: [{ name: 'Site institucional', description: 'Cinco páginas', quantity: 2, unitCents: 150_050, totalCents: 300_100, billingType: 'ONE_TIME' }],
  oneTimeCents: 300_100,
  monthlyCents: 0
};

async function pages(bytes: Uint8Array) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await getDocument({ data: bytes.slice() }).promise;
  const result = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);
    const content = await page.getTextContent();
    const items = content.items.flatMap((item) => ('str' in item && item.str.trim() ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height }] : []));
    result.push({ items, width: page.getViewport({ scale: 1 }).width, height: page.getViewport({ scale: 1 }).height, text: items.map((item) => item.text).join(' ').replace(/\s+/g, ' ') });
  }
  return result;
}

/** Nothing leaves the sheet and no two pieces of text sit on each other. */
function expectTidy(sheets: Awaited<ReturnType<typeof pages>>) {
  for (const { items, width, height } of sheets) {
    for (const item of items) {
      expect(item.x, item.text).toBeGreaterThanOrEqual(0);
      expect(item.x + item.width, item.text).toBeLessThanOrEqual(width);
      expect(item.y, item.text).toBeGreaterThan(0);
      expect(item.y + item.height, item.text).toBeLessThanOrEqual(height);
    }
    for (let a = 0; a < items.length; a += 1) for (let b = a + 1; b < items.length; b += 1) {
      const [one, two] = [items[a], items[b]];
      const overlap = one.x < two.x + two.width - 0.5 && two.x < one.x + one.width - 0.5
        && one.y < two.y + two.height * 0.7 && two.y < one.y + one.height * 0.7;
      expect(overlap, `"${one.text}" sobre "${two.text}"`).toBe(false);
    }
  }
}

describe('proposal PDF', () => {
  test('shows the company, the customer, quantities and both totals', async () => {
    const [first] = await pages(await renderProposalPdf({ ...sample, monthlyCents: 89_000, items: [...sample.items, { name: 'Suporte', description: '', quantity: 1, unitCents: 89_000, totalCents: 89_000, billingType: 'MONTHLY' }] }));

    for (const piece of ['Aurora Climatização', 'Padaria Santa Rosa', 'Site institucional', '2 × R$ 1.500,50', 'R$ 3.001,00', 'R$ 890,00', 'por mês', '15 dias', '13/01/2027', '29/12/2026']) expect(first.text).toContain(piece);
    expect(first.text).not.toContain('Rascunho');
  });

  test('a draft says so', async () => {
    const [first] = await pages(await renderProposalPdf({ ...sample, status: 'DRAFT' }));
    expect(first.text).toContain('Rascunho');
  });

  test('emoji and symbols outside the font are swapped or dropped, never an error', async () => {
    const odd = 'Café 🚀 “premium” ✓ → ≥ 10 👨‍👩‍👧 Ǎǹ 漢字\u0000\t fim';
    const bytes = await renderProposalPdf({
      ...sample, customerName: odd, notes: odd, deliveryTime: odd, company: { ...sample.company, name: odd },
      items: [{ ...sample.items[0], name: odd, description: odd }]
    });
    const [first] = await pages(bytes);
    expect(first.text).toContain('Café “premium” - -> >= 10 An fim');
    expect(first.text).not.toMatch(/[🚀✓漢]/u);
  });

  test('long names and many items break lines and pages without overlapping', async () => {
    const long = 'Manutenção preventiva e corretiva de centrais de climatização com monitoramento remoto '.repeat(3);
    const sheets = await pages(await renderProposalPdf({
      ...sample,
      customerName: long, company: { ...sample.company, name: long }, deliveryTime: long,
      notes: `${'Palavrasemespaçoalgum'.repeat(20)}\n${long.repeat(12)}`,
      items: Array.from({ length: 20 }, (_, index) => ({ ...sample.items[0], name: `${index + 1}. ${long}`, description: long.repeat(3), unitCents: 999_999_999_900, totalCents: 999_999_999_900 })),
      oneTimeCents: 999_999_999_999, monthlyCents: 999_999_999_999
    }));

    expect(sheets.length).toBeGreaterThan(2);
    expectTidy(sheets);
    expect(sheets.map((sheet) => sheet.text).join(' ')).toContain('20. Manutenção');
    expect(sheets.at(-1)!.text).toContain(`${sheets.length} de ${sheets.length}`);
  });

  test('a logo that cannot be read leaves the name in its place', async () => {
    const bytes = await renderProposalPdf({ ...sample, company: { ...sample.company, logo: 'data:image/webp;base64,UklGRgAAAABXRUJQ' } });
    expect((await pages(bytes))[0].text).toContain('Aurora Climatização');
  });

  test('a WebP logo is embedded', async () => {
    const sharp = (await import('sharp')).default;
    const webp = await sharp({ create: { width: 200, height: 80, channels: 4, background: '#ff0000' } }).webp().toBuffer();
    const logo = `data:image/webp;base64,${webp.toString('base64')}`;

    const bytes = await renderProposalPdf({ ...sample, company: { ...sample.company, logo } });

    expect(Buffer.from(bytes).includes('/Subtype /Image') || bytes.length > (await renderProposalPdf(sample)).length + 200).toBe(true);
  });

  test.each(['#a7d81a', '#000000', '#ffffff', '#fef08a', '#050a30', '#1d4ed8', '#ff00ff', '#777777'])('stays readable with %s', (primary) => {
    const colors = proposalColors({ primary, secondary: primary });
    expect(contrast(colors.onBand, colors.band)).toBeGreaterThanOrEqual(4.5);
    for (const color of [colors.brandText, colors.accent, colors.ink, colors.muted]) {
      for (const paper of ['#ffffff', colors.soft]) expect(contrast(color, paper)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
