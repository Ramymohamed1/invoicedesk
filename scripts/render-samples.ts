/**
 * Renders sample invoice PDFs so the Arabic layout can be looked at, not just
 * assumed. Writes to /tmp/invoicedesk-samples by default.
 *
 *   npx tsx scripts/render-samples.ts [outputDirectory]
 *
 * The invoices are built in memory, so no database is needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { PublicInvoice } from '../src/models/invoice.model';
import type { InvoiceLang } from '../src/lib/i18n';
import { renderInvoicePdf } from '../src/views/pdf/invoice-pdf';

type InvoiceOverrides = {
  /** Document language; the labels and the reading direction come from it. */
  lang?: InvoiceLang;
  /** Draw a logo and a tax registration number, as a configured account would. */
  branded?: boolean;
  business?: Partial<PublicInvoice['user']>;
  client?: Partial<PublicInvoice['client']>;
  items?: Array<{ description: string; quantity: number; unitPriceCents: number }>;
  notes?: string | null;
  currency?: string;
  number?: string;
};

function makeInvoice(overrides: InvoiceOverrides = {}): PublicInvoice {
  const items = (overrides.items ?? []).map((item, index) => ({
    id: `item-${index}`,
    invoiceId: 'invoice-1',
    description: item.description,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    amountCents: Math.round(item.quantity * item.unitPriceCents),
    position: index,
  }));

  const subtotalCents = items.reduce((total, item) => total + item.amountCents, 0);
  const taxRate = 10;
  const taxCents = Math.round((subtotalCents * taxRate) / 100);
  const currency = overrides.currency ?? 'USD';

  return {
    id: 'invoice-1',
    userId: 'user-1',
    clientId: 'client-1',
    number: overrides.number ?? 'INV-0007',
    publicId: 'sample-public-id',
    status: 'SENT',
    issueDate: new Date('2026-03-01T00:00:00.000Z'),
    dueDate: new Date('2026-03-15T00:00:00.000Z'),
    currency,
    taxRate,
    subtotalCents,
    taxCents,
    totalCents: subtotalCents + taxCents,
    notes: overrides.notes === undefined ? 'Thanks for your business.' : overrides.notes,
    sentAt: new Date('2026-03-01T00:00:00.000Z'),
    paidAt: null,
    createdAt: new Date('2026-03-01T00:00:00.000Z'),
    updatedAt: new Date('2026-03-01T00:00:00.000Z'),
    items,
    client: {
      id: 'client-1',
      userId: 'user-1',
      name: 'Northwind Trading',
      company: 'Northwind Holdings',
      email: 'billing@northwind.test',
      address: '12 Harbour Road, Alexandria',
      notes: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      ...overrides.client,
    },
    user: {
      businessName: 'Ramy Mohamed Studio',
      businessEmail: 'hello@ramy.studio',
      businessPhone: '+20 100 000 0000',
      businessAddress: '7 El Gomhoria Street, Al Mansurah',
      currency,
      taxRegistrationNumber: overrides.branded ? '542-123-456' : null,
      invoiceLanguage: overrides.lang ?? 'en',
      logoMimeType: overrides.branded ? 'image/png' : null,
      logoData: overrides.branded ? sampleLogo() : null,
      ...overrides.business,
    },
  } as unknown as PublicInvoice;
}

/** Optional logo, so the placement can be looked at: SAMPLE_LOGO=/path/to/logo.png */
function sampleLogo(): string | null {
  const file = process.env.SAMPLE_LOGO;
  if (!file || !fs.existsSync(file)) return null;
  return fs.readFileSync(file).toString('base64');
}

const samples: Array<{ file: string; lang?: InvoiceLang; invoice: PublicInvoice }> = [
  {
    file: 'english.pdf',
    invoice: makeInvoice({
      items: [
        { description: 'Backend development', quantity: 10, unitPriceCents: 5000 },
        { description: 'Deployment and monitoring setup', quantity: 1, unitPriceCents: 20000 },
      ],
    }),
  },
  {
    file: 'english-arabic-document.pdf',
    lang: 'ar',
    invoice: makeInvoice({
      lang: 'ar',
      branded: true,
      items: [
        { description: 'Backend development', quantity: 10, unitPriceCents: 5000 },
        { description: 'Deployment and monitoring setup', quantity: 1, unitPriceCents: 20000 },
      ],
    }),
  },
  {
    file: 'english-branded.pdf',
    invoice: makeInvoice({
      branded: true,
      items: [
        { description: 'Backend development', quantity: 10, unitPriceCents: 5000 },
        { description: 'Deployment and monitoring setup', quantity: 1, unitPriceCents: 20000 },
      ],
    }),
  },
  {
    file: 'arabic.pdf',
    lang: 'ar',
    invoice: makeInvoice({
      lang: 'ar',
      branded: true,
      currency: 'EGP',
      business: {
        businessName: 'استوديو رامي للتصميم',
        businessAddress: '٧ شارع الجمهورية، المنصورة',
      },
      client: {
        name: 'شركة النور للتجارة',
        company: 'النور القابضة',
        email: 'accounts@alnoor.test',
        address: '١٢ شارع الجيش، القاهرة',
      },
      items: [
        { description: 'تطوير الواجهة الخلفية للمتجر الإلكتروني', quantity: 10, unitPriceCents: 50000 },
        { description: 'تصميم الهوية البصرية', quantity: 1, unitPriceCents: 200000 },
        { description: 'تدريب فريق العمل على النظام', quantity: 2, unitPriceCents: 75000 },
      ],
      notes: 'شكرًا لتعاملكم معنا. يُرجى تحويل المبلغ إلى الحساب البنكي المذكور في العقد.',
    }),
  },
  {
    file: 'mixed.pdf',
    invoice: makeInvoice({
      currency: 'EGP',
      business: { businessName: 'Ramy Mohamed Studio' },
      client: {
        name: 'شركة النور للتجارة',
        company: 'Al Noor Trading Co.',
        email: 'accounts@alnoor.test',
        address: '12 El Geish Street, Cairo',
      },
      items: [
        { description: 'Backend development', quantity: 10, unitPriceCents: 50000 },
        { description: 'تصميم واجهة المستخدم (UI/UX) للوحة التحكم', quantity: 4, unitPriceCents: 60000 },
        { description: 'Deployment on Render (free tier)', quantity: 1, unitPriceCents: 20000 },
      ],
      notes: 'Payment in EGP. الدفعة الثانية تُستحق بعد التسليم.',
    }),
  },
  {
    file: 'long-name.pdf',
    invoice: makeInvoice({
      currency: 'SAR',
      client: {
        name: 'شركة النور للتجارة والتوزيع والمقاولات العامة المحدودة',
        company: 'مجموعة النور القابضة للاستثمار والتطوير العقاري',
        address: 'طريق الملك فهد، برج النور، الدور الثاني عشر، الرياض ١٢٢١١',
      },
      items: [
        {
          description:
            'تطوير وتشغيل المنصة الإلكترونية بالكامل، بما في ذلك لوحة التحكم والتقارير المالية والربط مع نظام المحاسبة الحالي للشركة',
          quantity: 1,
          unitPriceCents: 1250000,
        },
        { description: 'Annual support plan', quantity: 1, unitPriceCents: 150000 },
      ],
    }),
  },
];

async function main(): Promise<void> {
  const outputDirectory = process.argv[2] ?? '/tmp/invoicedesk-samples';
  fs.mkdirSync(outputDirectory, { recursive: true });

  for (const sample of samples) {
    const pdf = await renderInvoicePdf(sample.invoice, { lang: sample.lang ?? sample.invoice.user.invoiceLanguage });
    const file = path.join(outputDirectory, sample.file);
    fs.writeFileSync(file, pdf);
    console.log(`${file}  ${(pdf.length / 1024).toFixed(1)} KB`);
  }
}

void main();
