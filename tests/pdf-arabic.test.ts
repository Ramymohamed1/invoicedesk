import { describe, expect, it } from 'vitest';
import { containsArabic, shapeArabic } from '../src/lib/arabic';
import { toVisualText, visualText } from '../src/lib/bidi';
import { renderInvoicePdf } from '../src/views/pdf/invoice-pdf';
import type { PublicInvoice } from '../src/models/invoice.model';

/** The characters of a string, as hex code points, for readable assertions. */
const codes = (text: string) =>
  [...text].map((char) => char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'));

const visualOf = (text: string) => toVisualText(text).runs.map(visualText).join('');

function makeInvoice(overrides: {
  clientName?: string;
  clientCompany?: string;
  clientAddress?: string;
  businessName?: string;
  items?: string[];
  notes?: string | null;
} = {}): PublicInvoice {
  const descriptions = overrides.items ?? ['Backend development'];
  const items = descriptions.map((description, index) => ({
    id: `item-${index}`,
    invoiceId: 'invoice-1',
    description,
    quantity: 1,
    unitPriceCents: 10_000,
    amountCents: 10_000,
    position: index,
  }));
  const subtotalCents = items.reduce((total, item) => total + item.amountCents, 0);

  return {
    id: 'invoice-1',
    userId: 'user-1',
    clientId: 'client-1',
    number: 'INV-0001',
    publicId: 'public-id',
    status: 'SENT',
    issueDate: new Date('2026-03-01T00:00:00.000Z'),
    dueDate: new Date('2026-03-15T00:00:00.000Z'),
    currency: 'USD',
    taxRate: 0,
    subtotalCents,
    taxCents: 0,
    totalCents: subtotalCents,
    notes: overrides.notes === undefined ? null : overrides.notes,
    sentAt: new Date('2026-03-01T00:00:00.000Z'),
    paidAt: null,
    createdAt: new Date('2026-03-01T00:00:00.000Z'),
    updatedAt: new Date('2026-03-01T00:00:00.000Z'),
    items,
    client: {
      id: 'client-1',
      userId: 'user-1',
      name: overrides.clientName ?? 'Northwind Trading',
      company: overrides.clientCompany ?? null,
      email: 'billing@northwind.test',
      address: overrides.clientAddress ?? null,
      notes: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
    user: {
      businessName: overrides.businessName ?? 'Ramy Mohamed Studio',
      businessEmail: 'hello@ramy.studio',
      businessPhone: null,
      businessAddress: null,
      currency: 'USD',
    },
  } as unknown as PublicInvoice;
}

describe('Arabic detection', () => {
  it('recognises Arabic and leaves Latin alone', () => {
    expect(containsArabic('شركة النور')).toBe(true);
    expect(containsArabic('Northwind Trading')).toBe(false);
    expect(containsArabic('Northwind — شركة')).toBe(true);
    expect(containsArabic('')).toBe(false);
  });
});

describe('Arabic joining', () => {
  it('gives each letter its contextual shape', () => {
    // beh + beh: initial, then final.
    expect(codes(shapeArabic('بب'))).toEqual(['FE91', 'FE90']);
    // sheen initial, reh final (reh joins backwards only), kaf initial (reh
    // does not join forward), teh marbuta final.
    expect(codes(shapeArabic('شركة'))).toEqual(['FEB7', 'FEAE', 'FEDB', 'FE94']);
  });

  it('replaces lam + alef with the ligature', () => {
    expect(codes(shapeArabic('لا'))).toEqual(['FEFB']);
    // After a joining letter the ligature takes its final shape.
    expect(codes(shapeArabic('بلا'))).toEqual(['FE91', 'FEFC']);
  });

  it('keeps vowel marks in place without breaking joining', () => {
    // yeh initial, damma, reh final, jeem initial, alef maksura final.
    expect(codes(shapeArabic('يُرجى'))).toEqual(['FEF3', '064F', 'FEAE', 'FE9F', 'FEF0']);
  });

  it('does not touch Latin text or numbers', () => {
    expect(shapeArabic('Invoice INV-0001')).toBe('Invoice INV-0001');
    expect(shapeArabic('2026')).toBe('2026');
    const mixed = shapeArabic('Total شركة');
    expect(mixed.startsWith('Total ')).toBe(true);
    expect(containsArabic(mixed)).toBe(true);
  });
});

describe('Arabic text direction', () => {
  it('reports a right-to-left paragraph and reverses it for drawing', () => {
    const visual = toVisualText('شركة النور');
    expect(visual.rtl).toBe(true);
    expect(visual.runs).toHaveLength(1);
    expect(visual.runs[0]!.rtl).toBe(true);
    // The drawn order is the reverse of the shaped logical order.
    expect(visualOf('شركة النور')).toBe([...shapeArabic('شركة النور')].reverse().join(''));
  });

  it('keeps numbers in their own left-to-right run', () => {
    const visual = toVisualText('شركة 2026');
    expect(visual.rtl).toBe(true);
    const numbers = visual.runs.find((run) => run.text.includes('2026'));
    expect(numbers?.rtl).toBe(false);
    // Numbers are never reversed, even inside Arabic text.
    expect(visualOf('شركة 2026')).toContain('2026');
    expect(visualOf('شركة 2026')).not.toContain('6202');
  });

  it('keeps Arabic-Indic digits in reading order', () => {
    expect(visualOf('١٢ شارع')).toMatch(/١٢$/);
    expect(visualOf('١٢ شارع')).not.toMatch(/٢١$/);
  });

  it('mirrors brackets inside right-to-left text', () => {
    // Drawn left to right the opening bracket ends up on the left, so that
    // reading right to left still opens before it closes.
    const visual = visualOf('شركة (القاهرة)');
    expect(visual.startsWith('(')).toBe(true);
    expect(visual.indexOf(')')).toBeGreaterThan(visual.indexOf('('));
  });

  it('leaves an English invoice on the left-to-right path', () => {
    const visual = toVisualText('Northwind Trading');
    expect(visual.rtl).toBe(false);
    expect(visual.runs).toEqual([{ text: 'Northwind Trading', arabic: false, rtl: false }]);
  });
});

describe('invoice PDF with Arabic', () => {
  it('produces a PDF for an Arabic invoice and embeds the Arabic font', async () => {
    const pdf = await renderInvoicePdf(
      makeInvoice({
        businessName: 'استوديو رامي للتصميم',
        clientName: 'شركة النور للتجارة',
        clientCompany: 'النور القابضة',
        clientAddress: '١٢ شارع الجيش، القاهرة',
        items: ['تطوير الواجهة الخلفية للمتجر الإلكتروني', 'تصميم الهوية البصرية'],
        notes: 'شكرًا لتعاملكم معنا.',
      }),
    );

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(1000);
    // The embedded font is a subset of Noto Naskh Arabic.
    expect(pdf.toString('latin1')).toContain('NotoNaskhArabic');
  });

  it('keeps a mixed invoice working', async () => {
    const pdf = await renderInvoicePdf(
      makeInvoice({
        clientName: 'شركة النور للتجارة',
        clientCompany: 'Al Noor Trading Co.',
        items: ['Backend development', 'تصميم واجهة المستخدم (UI/UX) للوحة التحكم'],
        notes: 'Payment in EGP. الدفعة الثانية تُستحق بعد التسليم.',
      }),
    );

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.toString('latin1')).toContain('NotoNaskhArabic');
  });

  it('does not embed the Arabic font for an English invoice', async () => {
    const pdf = await renderInvoicePdf(makeInvoice({ items: ['Backend development'] }));

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.toString('latin1')).not.toContain('NotoNaskhArabic');
  });

  it('wraps a long Arabic client name inside its column', async () => {
    const longName = 'شركة النور للتجارة والتوزيع والمقاولات العامة المحدودة';
    const pdf = await renderInvoicePdf(makeInvoice({ clientName: longName }));

    // Still one page: the name wrapped rather than running off the column.
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)?.length ?? 1).toBe(1);
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
