import PDFDocument from 'pdfkit';
import { formatDate } from '../../lib/dates';
import { formatMoneyPlain } from '../../lib/money';
import { containsArabic } from '../../lib/arabic';
import type { PublicInvoice } from '../../models/invoice.model';
import { drawText, measureTextHeight, registerInvoiceFonts, type TextBox } from './pdf-text';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const INK = '#101828';
const MUTED = '#667085';
const LINE = '#E4E7EC';
const ACCENT = '#4F46E5';
const ACCENT_SOFT = '#EEF2FF';
const SOFT = '#F9FAFB';

const STATUS_STYLE: Record<string, { label: string; color: string; background: string }> = {
  DRAFT: { label: 'DRAFT', color: '#475467', background: '#F2F4F7' },
  SENT: { label: 'SENT', color: '#1D4ED8', background: '#EFF4FF' },
  PAID: { label: 'PAID', color: '#047857', background: '#ECFDF3' },
  OVERDUE: { label: 'OVERDUE', color: '#B42318', background: '#FEF3F2' },
};

export function renderInvoicePdf(invoice: PublicInvoice): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    info: {
      Title: `Invoice ${invoice.number}`,
      Author: invoice.user.businessName,
      Subject: `Invoice ${invoice.number} for ${invoice.client.name}`,
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  drawInvoice(doc, invoice);
  doc.end();

  return finished;
}

/**
 * The Arabic face is only registered when the invoice actually contains Arabic,
 * so an English invoice embeds exactly the fonts it always did.
 */
function needsArabicFonts(invoice: PublicInvoice): boolean {
  const values: Array<string | null | undefined> = [
    invoice.user.businessName,
    invoice.user.businessEmail,
    invoice.user.businessPhone,
    invoice.user.businessAddress,
    invoice.client.name,
    invoice.client.company,
    invoice.client.email,
    invoice.client.address,
    invoice.notes,
    ...invoice.items.map((item) => item.description),
  ];
  return values.some((value) => typeof value === 'string' && containsArabic(value));
}

function drawInvoice(doc: PDFKit.PDFDocument, invoice: PublicInvoice): void {
  if (needsArabicFonts(invoice)) registerInvoiceFonts(doc);

  const money = (cents: number) => formatMoneyPlain(cents, invoice.currency);
  const business = invoice.user;
  const status = STATUS_STYLE[invoice.status] ?? STATUS_STYLE.DRAFT!;

  // Top accent bar
  doc.rect(0, 0, PAGE_WIDTH, 6).fill(ACCENT);

  // Business identity, left
  let businessY =
    drawText(doc, business.businessName, {
      x: MARGIN,
      y: 58,
      width: 280,
      size: 18,
      weight: 'bold',
      color: INK,
    }) + 4;
  for (const line of [business.businessEmail, business.businessPhone, business.businessAddress]) {
    if (!line) continue;
    businessY =
      drawText(doc, line, {
        x: MARGIN,
        y: businessY,
        width: 270,
        size: 9,
        color: MUTED,
        lineGap: 1,
      }) + 1;
  }

  // Document title, right
  doc.font('Helvetica-Bold').fontSize(24).fillColor(INK).text('INVOICE', MARGIN, 58, {
    width: CONTENT_WIDTH,
    align: 'right',
  });
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(invoice.number, MARGIN, 88, {
    width: CONTENT_WIDTH,
    align: 'right',
  });

  doc.font('Helvetica-Bold').fontSize(8);
  const pillWidth = doc.widthOfString(status.label) + 22;
  const pillX = PAGE_WIDTH - MARGIN - pillWidth;
  doc.roundedRect(pillX, 106, pillWidth, 18, 9).fill(status.background);
  doc.fillColor(status.color).text(status.label, pillX, 111, {
    width: pillWidth,
    align: 'center',
    characterSpacing: 0.7,
  });

  doc.moveTo(MARGIN, 148).lineTo(PAGE_WIDTH - MARGIN, 148).lineWidth(1).strokeColor(LINE).stroke();

  // Billed to
  doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('BILLED TO', MARGIN, 168, { characterSpacing: 0.8 });
  let clientY =
    drawText(doc, invoice.client.name, {
      x: MARGIN,
      y: 184,
      width: 250,
      size: 11,
      weight: 'bold',
      color: INK,
    }) + 2;
  for (const line of [invoice.client.company, invoice.client.email, invoice.client.address]) {
    if (!line) continue;
    clientY =
      drawText(doc, line, {
        x: MARGIN,
        y: clientY,
        width: 250,
        size: 9,
        color: MUTED,
        lineGap: 1,
      }) + 1;
  }

  // Invoice meta, right
  const metaX = 340;
  let metaY = 168;
  const metaRow = (label: string, value: string) => {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(label, metaX, metaY, { width: 80 });
    drawText(doc, value, {
      x: metaX + 80,
      y: metaY,
      width: PAGE_WIDTH - MARGIN - metaX - 80,
      size: 9,
      color: INK,
      align: 'right',
    });
    metaY += 16;
  };
  metaRow('Issue date', formatDate(invoice.issueDate));
  metaRow('Due date', formatDate(invoice.dueDate));
  metaRow('Amount due', money(invoice.totalCents));

  // Line items table
  let tableY = Math.max(clientY, metaY) + 26;

  const drawTableHeader = (y: number) => {
    doc.rect(MARGIN, y, CONTENT_WIDTH, 22).fill(SOFT);
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
    doc.text('DESCRIPTION', MARGIN + 8, y + 7, { width: 240, characterSpacing: 0.6 });
    doc.text('QTY', 330, y + 7, { width: 40, align: 'right', characterSpacing: 0.6 });
    doc.text('UNIT PRICE', 378, y + 7, { width: 80, align: 'right', characterSpacing: 0.6 });
    doc.text('AMOUNT', 458, y + 7, { width: 81, align: 'right', characterSpacing: 0.6 });
  };

  drawTableHeader(tableY);
  let rowY = tableY + 22;

  const descriptionBox: TextBox = { x: MARGIN + 8, y: 0, width: 240, size: 9.5, color: INK };

  for (const item of invoice.items) {
    const descriptionHeight = measureTextHeight(doc, item.description, descriptionBox);
    const rowHeight = Math.max(28, descriptionHeight + 16);

    if (rowY + rowHeight > PAGE_HEIGHT - MARGIN - 150) {
      doc.addPage();
      rowY = MARGIN;
      drawTableHeader(rowY);
      rowY += 22;
    }

    drawText(doc, item.description, { ...descriptionBox, y: rowY + 9 });
    doc.font('Helvetica').fontSize(9.5).fillColor(INK);
    doc.text(Number(item.quantity).toString(), 330, rowY + 9, { width: 40, align: 'right' });
    doc.text(money(item.unitPriceCents), 378, rowY + 9, { width: 80, align: 'right' });
    doc.font('Helvetica-Bold').text(money(item.amountCents), 458, rowY + 9, { width: 81, align: 'right' });

    rowY += rowHeight;
    doc.moveTo(MARGIN, rowY).lineTo(PAGE_WIDTH - MARGIN, rowY).lineWidth(0.5).strokeColor(LINE).stroke();
  }

  // Totals
  let totalsY = rowY + 18;
  const totalRow = (label: string, value: string) => {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(label, 330, totalsY, { width: 120 });
    doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(value, 450, totalsY, { width: 89, align: 'right' });
    totalsY += 17;
  };

  totalRow('Subtotal', money(invoice.subtotalCents));
  totalRow(`Tax (${Number(invoice.taxRate).toFixed(2).replace(/\.00$/, '')}%)`, money(invoice.taxCents));

  totalsY += 6;
  doc.roundedRect(330, totalsY, 217.28, 36, 6).fill(ACCENT_SOFT);
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#3538CD').text('TOTAL', 346, totalsY + 14, { characterSpacing: 0.8 });
  doc.font('Helvetica-Bold').fontSize(13).fillColor(INK).text(money(invoice.totalCents), 330, totalsY + 11, {
    width: 203,
    align: 'right',
  });
  totalsY += 36;

  if (invoice.status !== 'PAID') {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`Payment due by ${formatDate(invoice.dueDate)}`, 330, totalsY + 10, {
      width: 217,
      align: 'right',
    });
    totalsY += 26;
  }

  // Notes
  if (invoice.notes) {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('NOTES', MARGIN, rowY + 18, { characterSpacing: 0.8 });
    drawText(doc, invoice.notes, {
      x: MARGIN,
      y: rowY + 34,
      width: 250,
      size: 9,
      color: INK,
      lineGap: 2,
    });
  }

  // Footer. Kept well above the bottom margin so pdfkit never spills it onto
  // a second page.
  const footerY = PAGE_HEIGHT - 86;
  if (Math.max(totalsY, rowY + 110) < footerY) {
    doc.moveTo(MARGIN, footerY).lineTo(PAGE_WIDTH - MARGIN, footerY).lineWidth(0.5).strokeColor(LINE).stroke();
    drawText(doc, `${business.businessName}  ·  Invoice ${invoice.number}  ·  ${money(invoice.totalCents)}`, {
      x: MARGIN,
      y: footerY + 12,
      width: CONTENT_WIDTH,
      size: 8,
      color: MUTED,
      align: 'center',
      singleLine: true,
    });
  }
}
