/*
 * One proposal version on A4: the company's colour band and logo, the services, the totals.
 * Every line is measured before it is drawn, so long text wraps and flows to the next page.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';

import { printablePdfText } from '../pdf-text';
import { proposalColors } from './colors';
import type { ProposalCompany, ProposalDocument } from './document';
import { day, money } from './input';

const [pageWidth, pageHeight] = [595.28, 841.89];
const margin = 48;
const width = pageWidth - margin * 2;
/** Nothing is written below this line, which belongs to the footer. */
const floor = 64;

const color = (hex: string) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);

/** The logo as PNG, small. pdf-lib cannot read WebP, so everything goes through sharp (shipped with Next). */
async function embedLogo(pdf: PDFDocument, logo: string | null): Promise<PDFImage | null> {
  const data = logo?.split(',')[1];
  if (!data) return null;
  try {
    const { default: sharp } = await import('sharp');
    const png = await sharp(Buffer.from(data, 'base64'), { limitInputPixels: 4096 * 4096 })
      .resize({ width: 600, height: 240, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    return await pdf.embedPng(png);
  } catch {
    // A damaged logo must not keep the proposal from going out: the name stands in its place.
    return null;
  }
}

export async function renderProposalPdf(proposal: ProposalDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const colors = proposalColors(proposal.company);
  const clean = (text: string) => printablePdfText(text, supported);
  const line = (text: string) => clean(text).replaceAll('\n', ' ');
  const companyName = line(proposal.company.name);
  const customerName = line(proposal.customerName) || 'Cliente';

  pdf.setTitle(`Proposta - ${customerName}`);
  pdf.setAuthor(companyName);
  pdf.setCreator('Arvello Approach');

  /** Lines that fit `room`; a word longer than the line is cut where it must. */
  const wrap = (text: string, font: PDFFont, size: number, room: number) => clean(text).split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let current = '';
    for (const word of paragraph.split(' ')) {
      const joined = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(joined, size) <= room) { current = joined; continue; }
      if (current) lines.push(current);
      current = '';
      for (const char of word) {
        if (current && font.widthOfTextAtSize(current + char, size) > room) { lines.push(current); current = ''; }
        current += char;
      }
    }
    lines.push(current);
    return lines;
  });

  let page: PDFPage = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight;
  const newPage = () => {
    page = pdf.addPage([pageWidth, pageHeight]);
    page.drawRectangle({ x: 0, y: pageHeight - 6, width: pageWidth, height: 6, color: color(colors.band) });
    y = pageHeight - 48;
  };
  const room = (height: number) => { if (y - height < floor) newPage(); };
  /** Writes downwards from `y`, the top of the block, one line at a time. */
  const write = (text: string, options: { size?: number; font?: PDFFont; ink?: string; x?: number; w?: number; leading?: number } = {}) => {
    const { size = 10.5, font = regular, ink = colors.ink, x = margin, w = width, leading = size * 1.45 } = options;
    for (const wrapped of wrap(text, font, size, w)) {
      room(leading);
      if (wrapped) page.drawText(wrapped, { x, y: y - size, size, font, color: color(ink) });
      y -= leading;
    }
  };
  const rule = () => page.drawLine({ start: { x: margin, y }, end: { x: margin + width, y }, thickness: 0.7, color: color(colors.line) });

  // Header: the company's colour, its logo (on a white or dark plate, where it can be seen) and name.
  const logo = await embedLogo(pdf, proposal.company.logo);
  const scale = logo ? Math.min(150 / logo.width, 48 / logo.height, 1) : 0;
  const plate = logo ? { width: logo.width * scale + 20, height: logo.height * scale + 16 } : null;
  const nameX = margin + (plate ? plate.width + 16 : 0);
  const nameLines = wrap(companyName, bold, 20, margin + width - nameX).slice(0, 4);
  const band = Math.max(plate?.height ?? 0, nameLines.length * 25) + 56;
  page.drawRectangle({ x: 0, y: pageHeight - band, width: pageWidth, height: band, color: color(colors.band) });
  if (logo && plate) {
    const bottom = pageHeight - band / 2 - plate.height / 2;
    page.drawRectangle({ x: margin, y: bottom, width: plate.width, height: plate.height, color: color(plateColor(proposal.company)) });
    page.drawImage(logo, { x: margin + 10, y: bottom + 8, width: logo.width * scale, height: logo.height * scale });
  }
  let nameY = pageHeight - band / 2 + (nameLines.length * 25) / 2 - 19;
  for (const text of nameLines) {
    page.drawText(text, { x: nameX, y: nameY, size: 20, font: bold, color: color(colors.onBand) });
    nameY -= 25;
  }
  y = pageHeight - band - 30;

  write(proposal.status === 'DRAFT' ? 'PROPOSTA COMERCIAL · Rascunho' : 'PROPOSTA COMERCIAL', { size: 9, font: bold, ink: colors.accent });
  y -= 4;
  write(customerName, { size: 24, font: bold, leading: 29 });
  y -= 4;
  write([`Emitida em ${day(proposal.issuedAt)}`, proposal.validUntil && `válida até ${day(proposal.validUntil)}`, `versão ${proposal.version}`].filter(Boolean).join(' · '), { size: 9.5, ink: colors.muted });
  if (proposal.deliveryTime) write(`Prazo: ${line(proposal.deliveryTime)}`, { size: 9.5, ink: colors.muted });
  y -= 22;

  const priceWidth = 170;
  const right = (text: string, font: PDFFont, size: number, ink: string, baseline: number, edge = margin + width) =>
    page.drawText(text, { x: edge - font.widthOfTextAtSize(text, size), y: baseline, size, font, color: color(ink) });

  for (const item of proposal.items) {
    const name = wrap(item.name, bold, 12, width - priceWidth - 16);
    // The name, its price and the first lines of the description stay together.
    room(20 + Math.max(name.length * 17, 34) + 30);
    rule();
    y -= 14;
    const top = y;
    right(money(item.totalCents), bold, 12, colors.ink, top - 12);
    const unit = item.quantity > 1 ? `${item.quantity} × ${money(item.unitCents)}` : '';
    const period = item.billingType === 'MONTHLY' ? 'por mês' : 'pagamento único';
    right([unit, period].filter(Boolean).join(' · '), regular, 9, colors.muted, top - 26);
    write(item.name, { size: 12, font: bold, w: width - priceWidth - 16, leading: 17 });
    y = Math.min(y, top - 30);
    if (item.description) { y -= 2; write(item.description, { size: 9.5, ink: colors.muted, w: width - 40 }); }
    y -= 14;
  }

  const totals = [
    ...(proposal.oneTimeCents || !proposal.monthlyCents ? [{ label: 'Pagamento único', value: money(proposal.oneTimeCents) }] : []),
    ...(proposal.monthlyCents ? [{ label: 'Mensal', value: `${money(proposal.monthlyCents)} por mês` }] : [])
  ];
  const box = totals.length * 30 + 20;
  room(box + 8);
  y -= 8;
  page.drawRectangle({ x: margin, y: y - box, width, height: box, color: color(colors.soft) });
  page.drawRectangle({ x: margin, y: y - box, width: 4, height: box, color: color(colors.band) });
  let totalY = y - 30;
  for (const total of totals) {
    page.drawText(total.label, { x: margin + 20, y: totalY, size: 11, font: regular, color: color(colors.muted) });
    right(total.value, bold, 16, colors.brandText, totalY - 2, margin + width - 16);
    totalY -= 30;
  }
  y -= box + 26;

  if (proposal.notes) {
    room(48);
    write('Condições e observações', { size: 11, font: bold });
    y -= 4;
    write(proposal.notes, { size: 10, ink: colors.muted });
  }

  const pages = pdf.getPages();
  const footer = wrap(companyName, regular, 8.5, width - 90)[0];
  pages.forEach((current, index) => {
    current.drawLine({ start: { x: margin, y: 42 }, end: { x: margin + width, y: 42 }, thickness: 0.7, color: color(colors.line) });
    if (footer) current.drawText(footer, { x: margin, y: 28, size: 8.5, font: regular, color: color(colors.muted) });
    const number = `${index + 1} de ${pages.length}`;
    current.drawText(number, { x: margin + width - regular.widthOfTextAtSize(number, 8.5), y: 28, size: 8.5, font: regular, color: color(colors.muted) });
  });

  return pdf.save();
}

/** White behind the logo, unless the logo itself is light. */
export function plateColor(company: Pick<ProposalCompany, 'logoTone'>) {
  return company.logoTone === 'light' ? '#161618' : '#ffffff';
}
