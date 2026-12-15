import PDFDocument from 'pdfkit';
import { formatMoneyPlain } from '../../lib/money';
import { containsArabic } from '../../lib/arabic';
import { formatInvoiceDate, invoiceLabels, toInvoiceLang, type InvoiceLang } from '../../lib/i18n';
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

const STATUS_STYLE: Record<string, { color: string; background: string }> = {
  DRAFT: { color: '#475467', background: '#F2F4F7' },
  SENT: { color: '#1D4ED8', background: '#EFF4FF' },
  PAID: { color: '#047857', background: '#ECFDF3' },
  OVERDUE: { color: '#B42318', background: '#FEF3F2' },
};

export interface InvoicePdfOptions {
  /** Document language. Defaults to the language chosen in the business settings. */
  lang?: InvoiceLang;
}

export function renderInvoicePdf(invoice: PublicInvoice, options: InvoicePdfOptions = {}): Promise<Buffer> {
  const lang = toInvoiceLang(options.lang ?? invoice.user.invoiceLanguage);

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

  drawInvoice(doc, invoice, lang);
  doc.end();

  return finished;
}

/**
 * The Arabic face is registered when the document is Arabic or any printed
 * value is, so an English invoice for an English client embeds exactly the
 * fonts it always did.
 */
function needsArabicFonts(invoice: PublicInvoice, lang: InvoiceLang): boolean {
  if (lang === 'ar') return true;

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

/**
 * pdfkit can measure an image before drawing it (`openImage` returns the
 * decoded image with its pixel size), but the bundled type definitions do not
 * declare it, so this is the one place that reaches for it.
 */
function openImage(doc: PDFKit.PDFDocument, buffer: Buffer): { width: number; height: number } {
  return (doc as unknown as { openImage(data: Buffer): { width: number; height: number } }).openImage(buffer);
}

interface LogoBox {
  buffer: Buffer;
  width: number;
  height: number;
}

/** The stored logo, scaled to fit the identity block. Corrupt data is skipped, not fatal. */
function readLogo(doc: PDFKit.PDFDocument, invoice: PublicInvoice): LogoBox | null {
  const data = invoice.user.logoData;
  if (!data) return null;

  try {
    const buffer = Buffer.from(data, 'base64');
    const image = openImage(doc, buffer);
    const scale = Math.min(96 / image.width, 30 / image.height, 1);
    return { buffer, width: image.width * scale, height: image.height * scale };
  } catch {
    return null;
  }
}

function drawInvoice(doc: PDFKit.PDFDocument, invoice: PublicInvoice, lang: InvoiceLang): void {
  if (needsArabicFonts(invoice, lang)) registerInvoiceFonts(doc);

  const L = invoiceLabels(lang);
  const rtl = L.rtl;
  const money = (cents: number) => formatMoneyPlain(cents, invoice.currency);
  const date = (value: Date) => formatInvoiceDate(value, lang);
  const business = invoice.user;
  const statusStyle = STATUS_STYLE[invoice.status] ?? STATUS_STYLE.DRAFT!;
  const statusLabel = L.status[invoice.status] ?? L.status.DRAFT;

  // Right-to-left documents mirror the columns instead of just translating the
  // labels, so the page reads the way an Arabic invoice is expected to.
  const mirror = (x: number, width: number) => (rtl ? PAGE_WIDTH - x - width : x);
  const identityAlign: 'left' | 'right' = rtl ? 'right' : 'left';
  const numericAlign: 'left' | 'right' = rtl ? 'left' : 'right';

  // Top accent bar
  doc.rect(0, 0, PAGE_WIDTH, 6).fill(ACCENT);

  // Business identity and logo, on the reading side of the page
  const identityWidth = 300;
  const logoGap = 14;
  const logo = readLogo(doc, invoice);
  const logoWidth = logo ? logo.width : 0;
  const textWidth = identityWidth - (logo ? logoWidth + logoGap : 0);
  const textX = rtl
    ? PAGE_WIDTH - MARGIN - logoWidth - (logo ? logoGap : 0) - textWidth
    : MARGIN + logoWidth + (logo ? logoGap : 0);

  if (logo) {
    const logoX = rtl ? PAGE_WIDTH - MARGIN - logoWidth : MARGIN;
    doc.image(logo.buffer, logoX, 58, { width: logoWidth, height: logo.height });
  }

  let businessY =
    drawText(doc, business.businessName, {
      x: textX,
      y: 58,
      width: textWidth,
      size: 16,
      weight: 'bold',
      color: INK,
      align: identityAlign,
    }) + 4;

  const identityLines = [
    business.businessEmail,
    business.businessPhone,
    business.businessAddress,
    business.taxRegistrationNumber ? `${L.taxRegistration}: ${business.taxRegistrationNumber}` : null,
  ].filter((line): line is string => Boolean(line));

  for (const line of identityLines) {
    businessY =
      drawText(doc, line, {
        x: textX,
        y: businessY,
        width: textWidth,
        size: 9,
        color: MUTED,
        lineGap: 1,
        align: identityAlign,
      }) + 1;
  }

  // Document title, on the opposite side
  drawText(doc, L.documentTitle, {
    x: MARGIN,
    y: 58,
    width: CONTENT_WIDTH,
    size: 24,
    weight: 'bold',
    color: INK,
    align: rtl ? 'left' : 'right',
    singleLine: true,
  });
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(invoice.number, MARGIN, 88, {
    width: CONTENT_WIDTH,
    align: rtl ? 'left' : 'right',
  });

  // Status pill. No character spacing: PDFKit spreads it unevenly across the
  // glyphs, which is what printed "B I L LED TO" instead of "BILLED TO".
  const statusFont = rtl ? 'InvoiceArabic-Bold' : 'Helvetica-Bold';
  doc.font(statusFont).fontSize(8);
  const pillWidth = doc.widthOfString(statusLabel) + 24;
  const pillX = rtl ? MARGIN : PAGE_WIDTH - MARGIN - pillWidth;
  doc.roundedRect(pillX, 106, pillWidth, 18, 9).fill(statusStyle.background);
  drawText(doc, statusLabel, {
    x: pillX,
    y: 111,
    width: pillWidth,
    size: 8,
    weight: 'bold',
    color: statusStyle.color,
    align: 'center',
    singleLine: true,
  });

  // The identity block can run to four lines, so the rule follows it instead of
  // sitting at a fixed height where a long address would cross it.
  const dividerY = Math.max(148, businessY + 10);
  doc.moveTo(MARGIN, dividerY).lineTo(PAGE_WIDTH - MARGIN, dividerY).lineWidth(1).strokeColor(LINE).stroke();

  // Billed to
  const partyWidth = 250;
  const partyX = rtl ? PAGE_WIDTH - MARGIN - partyWidth : MARGIN;
  drawText(doc, L.billedTo, {
    x: partyX,
    y: dividerY + 20,
    width: partyWidth,
    size: 8,
    weight: 'bold',
    color: MUTED,
    align: identityAlign,
    singleLine: true,
  });

  let clientY =
    drawText(doc, invoice.client.name, {
      x: partyX,
      y: dividerY + 36,
      width: partyWidth,
      size: 11,
      weight: 'bold',
      color: INK,
      align: identityAlign,
    }) + 2;

  for (const line of [invoice.client.company, invoice.client.email, invoice.client.address]) {
    if (!line) continue;
    clientY =
      drawText(doc, line, {
        x: partyX,
        y: clientY,
        width: partyWidth,
        size: 9,
        color: MUTED,
        lineGap: 1,
        align: identityAlign,
      }) + 1;
  }

  // Invoice meta, opposite side
  const metaWidth = 217.28;
  const metaX = rtl ? MARGIN : PAGE_WIDTH - MARGIN - metaWidth;
  const metaLabelWidth = 80;
  const metaValueWidth = metaWidth - metaLabelWidth;
  let metaY = dividerY + 20;

  const metaRow = (labelText: string, value: string) => {
    if (rtl) {
      drawText(doc, value, {
        x: metaX,
        y: metaY,
        width: metaValueWidth,
        size: 9,
        color: INK,
        align: 'right',
        singleLine: true,
      });
      drawText(doc, labelText, {
        x: metaX + metaValueWidth,
        y: metaY,
        width: metaLabelWidth,
        size: 9,
        color: MUTED,
        align: 'right',
        singleLine: true,
      });
    } else {
      drawText(doc, labelText, {
        x: metaX,
        y: metaY,
        width: metaLabelWidth,
        size: 9,
        color: MUTED,
        singleLine: true,
      });
      drawText(doc, value, {
        x: metaX + metaLabelWidth,
        y: metaY,
        width: metaValueWidth,
        size: 9,
        color: INK,
        align: 'right',
        singleLine: true,
      });
    }
    metaY += 16;
  };

  metaRow(L.issueDate, date(invoice.issueDate));
  metaRow(L.dueDate, date(invoice.dueDate));
  metaRow(L.amountDue, money(invoice.totalCents));

  // Line items table
  let tableY = Math.max(clientY, metaY) + 26;

  const descColumn = { x: mirror(MARGIN + 8, 240), width: 240 };
  const qtyColumn = { x: mirror(330, 40), width: 40 };
  const unitColumn = { x: mirror(378, 80), width: 80 };
  const amountColumn = { x: mirror(458, 81), width: 81 };

  const drawTableHeader = (y: number) => {
    doc.rect(MARGIN, y, CONTENT_WIDTH, 22).fill(SOFT);
    const header = (text: string, column: { x: number; width: number }, align: 'left' | 'right') =>
      drawText(doc, text, {
        x: column.x,
        y: y + 7,
        width: column.width,
        size: 8,
        weight: 'bold',
        color: MUTED,
        align,
        singleLine: true,
      });

    header(L.description, descColumn, identityAlign);
    header(L.qty, qtyColumn, numericAlign);
    header(L.unitPrice, unitColumn, numericAlign);
    header(L.amount, amountColumn, numericAlign);
  };

  drawTableHeader(tableY);
  let rowY = tableY + 22;

  const descriptionBox: TextBox = {
    x: descColumn.x,
    y: 0,
    width: descColumn.width,
    size: 9.5,
    color: INK,
    align: identityAlign,
  };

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
    drawText(doc, Number(item.quantity).toString(), {
      x: qtyColumn.x,
      y: rowY + 9,
      width: qtyColumn.width,
      size: 9.5,
      color: INK,
      align: numericAlign,
      singleLine: true,
    });
    drawText(doc, money(item.unitPriceCents), {
      x: unitColumn.x,
      y: rowY + 9,
      width: unitColumn.width,
      size: 9.5,
      color: INK,
      align: numericAlign,
      singleLine: true,
    });
    drawText(doc, money(item.amountCents), {
      x: amountColumn.x,
      y: rowY + 9,
      width: amountColumn.width,
      size: 9.5,
      weight: 'bold',
      color: INK,
      align: numericAlign,
      singleLine: true,
    });

    rowY += rowHeight;
    doc.moveTo(MARGIN, rowY).lineTo(PAGE_WIDTH - MARGIN, rowY).lineWidth(0.5).strokeColor(LINE).stroke();
  }

  // Totals, on the reading side under the table
  const totalsWidth = 217.28;
  const totalsX = rtl ? MARGIN : PAGE_WIDTH - MARGIN - totalsWidth;
  const totalLabelWidth = 120;
  const totalValueWidth = totalsWidth - totalLabelWidth;
  let totalsY = rowY + 18;

  const totalRow = (labelText: string, value: string) => {
    if (rtl) {
      drawText(doc, value, {
        x: totalsX,
        y: totalsY,
        width: totalValueWidth,
        size: 9.5,
        color: INK,
        align: 'right',
        singleLine: true,
      });
      drawText(doc, labelText, {
        x: totalsX + totalValueWidth,
        y: totalsY,
        width: totalLabelWidth,
        size: 9,
        color: MUTED,
        align: 'right',
        singleLine: true,
      });
    } else {
      drawText(doc, labelText, {
        x: totalsX,
        y: totalsY,
        width: totalLabelWidth,
        size: 9,
        color: MUTED,
        singleLine: true,
      });
      drawText(doc, value, {
        x: totalsX + totalLabelWidth,
        y: totalsY,
        width: totalValueWidth,
        size: 9.5,
        color: INK,
        align: 'right',
        singleLine: true,
      });
    }
    totalsY += 17;
  };

  totalRow(L.subtotal, money(invoice.subtotalCents));
  totalRow(`${L.tax} (${Number(invoice.taxRate).toFixed(2).replace(/\.00$/, '')}%)`, money(invoice.taxCents));

  totalsY += 6;
  doc.roundedRect(totalsX, totalsY, totalsWidth, 36, 6).fill(ACCENT_SOFT);
  if (rtl) {
    drawText(doc, money(invoice.totalCents), {
      x: totalsX + 16,
      y: totalsY + 11,
      width: 100,
      size: 13,
      weight: 'bold',
      color: INK,
      align: 'left',
      singleLine: true,
    });
    drawText(doc, L.total, {
      x: totalsX + totalsWidth - 16 - 100,
      y: totalsY + 14,
      width: 100,
      size: 9,
      weight: 'bold',
      color: '#3538CD',
      align: 'right',
      singleLine: true,
    });
  } else {
    drawText(doc, L.total, {
      x: totalsX + 16,
      y: totalsY + 14,
      width: 100,
      size: 9,
      weight: 'bold',
      color: '#3538CD',
      singleLine: true,
    });
    drawText(doc, money(invoice.totalCents), {
      x: totalsX + totalsWidth - 16 - 100,
      y: totalsY + 11,
      width: 100,
      size: 13,
      weight: 'bold',
      color: INK,
      align: 'right',
      singleLine: true,
    });
  }
  totalsY += 36;

  if (invoice.status !== 'PAID') {
    drawText(doc, `${L.paymentDueBy} ${date(invoice.dueDate)}`, {
      x: totalsX,
      y: totalsY + 10,
      width: totalsWidth,
      size: 9,
      color: MUTED,
      align: 'right',
      singleLine: true,
    });
    totalsY += 26;
  }

  // Notes, on the opposite side so the two columns never collide
  if (invoice.notes) {
    const notesWidth = 250;
    const notesX = rtl ? PAGE_WIDTH - MARGIN - notesWidth : MARGIN;
    drawText(doc, L.notes, {
      x: notesX,
      y: rowY + 18,
      width: notesWidth,
      size: 8,
      weight: 'bold',
      color: MUTED,
      align: identityAlign,
      singleLine: true,
    });
    drawText(doc, invoice.notes, {
      x: notesX,
      y: rowY + 34,
      width: notesWidth,
      size: 9,
      color: INK,
      lineGap: 2,
      align: identityAlign,
    });
  }

  // Footer. Kept well above the bottom margin so pdfkit never spills it onto
  // a second page.
  const footerY = PAGE_HEIGHT - 86;
  if (Math.max(totalsY, rowY + 110) < footerY) {
    doc.moveTo(MARGIN, footerY).lineTo(PAGE_WIDTH - MARGIN, footerY).lineWidth(0.5).strokeColor(LINE).stroke();
    drawText(doc, `${business.businessName}  ·  ${L.documentTitle} ${invoice.number}  ·  ${money(invoice.totalCents)}`, {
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
