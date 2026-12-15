/**
 * Labels for the invoice document, in the two languages the app publishes it in.
 *
 * The app itself stays English; this only covers the document a business hands
 * to its own client (the public page and the PDF). Arabic is not a translation
 * layer bolted on top of a left-to-right layout: `rtl` tells the renderers to
 * mirror the columns, and the PDF draws Arabic through `pdf-text.ts`, which
 * shapes the letters and reorders them.
 */

export const INVOICE_LANGUAGES = ['en', 'ar'] as const;
export type InvoiceLang = (typeof INVOICE_LANGUAGES)[number];

export const DEFAULT_INVOICE_LANGUAGE: InvoiceLang = 'en';

export function isInvoiceLang(value: unknown): value is InvoiceLang {
  return value === 'en' || value === 'ar';
}

/** Coerces anything (a query parameter, a database value) to a supported language. */
export function toInvoiceLang(value: unknown, fallback: InvoiceLang = DEFAULT_INVOICE_LANGUAGE): InvoiceLang {
  return isInvoiceLang(value) ? value : fallback;
}

export interface InvoiceLabels {
  /** True when the document is laid out right to left. */
  rtl: boolean;
  documentTitle: string;
  billedTo: string;
  issueDate: string;
  dueDate: string;
  amountDue: string;
  description: string;
  qty: string;
  unitPrice: string;
  amount: string;
  subtotal: string;
  tax: string;
  total: string;
  notes: string;
  paymentDueBy: string;
  taxRegistration: string;
  status: Record<'DRAFT' | 'SENT' | 'PAID' | 'OVERDUE', string>;
  downloadPdf: string;
  paidTitle: string;
  paidOn: string;
  paidThanks: string;
  claimButton: string;
  claimHelp: string;
  claimSentNotice: string;
  claimPending: string;
  invoiceFrom: string;
  dueShort: string;
  /** Name of the other language, for the switch link. */
  otherLanguageName: string;
}

const ENGLISH: InvoiceLabels = {
  rtl: false,
  documentTitle: 'INVOICE',
  billedTo: 'BILLED TO',
  issueDate: 'Issue date',
  dueDate: 'Due date',
  amountDue: 'Amount due',
  description: 'DESCRIPTION',
  qty: 'QTY',
  unitPrice: 'UNIT PRICE',
  amount: 'AMOUNT',
  subtotal: 'Subtotal',
  tax: 'Tax',
  total: 'TOTAL',
  notes: 'NOTES',
  paymentDueBy: 'Payment due by',
  taxRegistration: 'Tax registration no.',
  status: { DRAFT: 'DRAFT', SENT: 'SENT', PAID: 'PAID', OVERDUE: 'OVERDUE' },
  downloadPdf: 'Download PDF',
  paidTitle: 'Paid',
  paidOn: 'on',
  paidThanks: 'thank you.',
  claimButton: 'I have paid this invoice',
  claimHelp: 'Let the business know you transferred the money. They confirm it on their side.',
  claimSentNotice: 'Thank you. The business has been told you paid and will confirm it.',
  claimPending: 'You reported this invoice as paid. Waiting for the business to confirm.',
  invoiceFrom: 'from',
  dueShort: 'Due',
  otherLanguageName: 'العربية',
};

const ARABIC: InvoiceLabels = {
  rtl: true,
  documentTitle: 'فاتورة',
  billedTo: 'فاتورة إلى',
  issueDate: 'تاريخ الإصدار',
  dueDate: 'تاريخ الاستحقاق',
  amountDue: 'المبلغ المستحق',
  description: 'البيان',
  qty: 'الكمية',
  unitPrice: 'سعر الوحدة',
  amount: 'المبلغ',
  subtotal: 'المجموع قبل الضريبة',
  tax: 'الضريبة',
  total: 'الإجمالي',
  notes: 'ملاحظات',
  paymentDueBy: 'السداد مستحق بحلول',
  taxRegistration: 'الرقم الضريبي',
  status: { DRAFT: 'مسودة', SENT: 'مرسلة', PAID: 'مدفوعة', OVERDUE: 'متأخرة' },
  downloadPdf: 'تحميل PDF',
  paidTitle: 'مدفوعة',
  paidOn: 'بتاريخ',
  paidThanks: 'شكرًا لك.',
  claimButton: 'لقد حوّلت المبلغ',
  claimHelp: 'أبلغ صاحب الفاتورة بأنك حوّلت المبلغ، وسيؤكد السداد من جانبه.',
  claimSentNotice: 'شكرًا لك. وصل إبلاغك بالسداد إلى صاحب الفاتورة وسيؤكده قريبًا.',
  claimPending: 'أبلغت عن سداد هذه الفاتورة، وبانتظار تأكيد صاحب الفاتورة.',
  invoiceFrom: 'من',
  dueShort: 'الاستحقاق',
  otherLanguageName: 'English',
};

const LABELS: Record<InvoiceLang, InvoiceLabels> = { en: ENGLISH, ar: ARABIC };

export function invoiceLabels(lang: InvoiceLang): InvoiceLabels {
  return LABELS[lang];
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

/**
 * Dates on the document. Latin digits are kept in both languages: they are what
 * Egyptian businesses read on a printed invoice, and they avoid mixing two
 * digit systems inside one table cell.
 */
export function formatInvoiceDate(date: Date, lang: InvoiceLang): string {
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }

  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = ARABIC_MONTHS[date.getUTCMonth()] ?? '';
  return `${day} ${month} ${date.getUTCFullYear()}`;
}
