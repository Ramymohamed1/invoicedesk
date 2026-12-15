import 'dotenv/config';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { addDays, todayUtc } from '../src/lib/dates';
import { computeTotals, type LineItemInput } from '../src/lib/totals';

const prisma = new PrismaClient();

const DEMO_EMAIL = 'demo@invoicedesk.dev';
const DEMO_PASSWORD = 'demo1234';

const clients = [
  {
    key: 'northwind',
    name: 'Sara Mansour',
    company: 'Northwind Trading',
    email: 'sara@northwind.co',
    address: '18 El Geish Street\nMansoura, Egypt',
    notes: 'Prefers a short monthly summary on the first of the month.',
  },
  {
    key: 'cedar',
    name: 'Omar Haddad',
    company: 'Cedar & Co',
    email: 'omar@cedarandco.com',
    address: 'Apt 4, 22 Baghdad Street\nCairo, Egypt',
    notes: 'Net 14 terms agreed in the retainer contract.',
  },
  {
    key: 'nile',
    name: 'Laila Fouad',
    company: 'Nile Analytics',
    email: 'laila@nileanalytics.io',
    address: 'Building B4, Smart Village\nGiza, Egypt',
    notes: 'Pays by bank transfer, reference is the invoice number.',
  },
];

interface SeedInvoice {
  clientKey: string;
  /** A fixed public id keeps the documented sample link stable across re-seeds. */
  publicId?: string;
  issueInDays: number;
  dueInDays: number;
  status: 'DRAFT' | 'SENT' | 'PAID' | 'OVERDUE';
  taxRate: number;
  notes: string;
  items: LineItemInput[];
  paidInDays?: number;
  sentInDays?: number;
}

const invoices: SeedInvoice[] = [
  {
    clientKey: 'northwind',
    issueInDays: -46,
    dueInDays: -32,
    status: 'OVERDUE',
    taxRate: 0,
    sentInDays: -46,
    notes: 'Payment by bank transfer within 14 days. Late payments carry a 2% monthly fee.',
    items: [
      { description: 'REST API integration with the Northwind stock system', quantity: 12, unitPriceCents: 5500 },
      { description: 'Database schema review and indexing plan', quantity: 3, unitPriceCents: 6500 },
      { description: 'Deployment runbook and handover session', quantity: 2, unitPriceCents: 4500 },
    ],
  },
  {
    clientKey: 'cedar',
    // The sample link used in the README and in the demo notes. It points at a
    // sent invoice on purpose, so a visitor sees an unpaid invoice and can try
    // the "I have paid" flow.
    publicId: 'yN2_EMOvbb2g',
    issueInDays: -18,
    dueInDays: 6,
    status: 'SENT',
    taxRate: 10,
    sentInDays: -18,
    notes: 'Thanks Omar. Bank details are on the contract, reference this invoice number.',
    items: [
      { description: 'NestJS orders module (CRUD, validation, Prisma migrations)', quantity: 24, unitPriceCents: 5000 },
      { description: 'Prisma schema design for multi-tenant billing', quantity: 1, unitPriceCents: 18000 },
      { description: 'Code review and pull request feedback', quantity: 4, unitPriceCents: 5000 },
    ],
  },
  {
    clientKey: 'nile',
    issueInDays: -30,
    dueInDays: -16,
    status: 'PAID',
    taxRate: 10,
    sentInDays: -30,
    paidInDays: -15,
    notes: 'Report delivery API with scheduled exports. Thank you for the quick payment.',
    items: [
      { description: 'Reporting API with scheduled PDF exports', quantity: 16, unitPriceCents: 6000 },
      { description: 'Docker setup and production deployment', quantity: 1, unitPriceCents: 25000 },
    ],
  },
];

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {
      passwordHash,
      businessName: 'Ramy Mohamed Studio',
      businessEmail: DEMO_EMAIL,
      businessPhone: '+20 100 123 4567',
      businessAddress: '12 El Gomhoreya Street\nMansoura, Egypt',
      currency: 'USD',
      invoicePrefix: 'INV',
      taxRegistrationNumber: '542-123-456',
      invoiceLanguage: 'en',
      nextInvoiceNumber: 1,
    },
    create: {
      email: DEMO_EMAIL,
      passwordHash,
      businessName: 'Ramy Mohamed Studio',
      businessEmail: DEMO_EMAIL,
      businessPhone: '+20 100 123 4567',
      businessAddress: '12 El Gomhoreya Street\nMansoura, Egypt',
      currency: 'USD',
      invoicePrefix: 'INV',
      taxRegistrationNumber: '542-123-456',
      invoiceLanguage: 'en',
      nextInvoiceNumber: 1,
    },
  });

  // Re-seeding is safe: the demo account's data is rebuilt from scratch.
  await prisma.invoice.deleteMany({ where: { userId: user.id } });
  await prisma.client.deleteMany({ where: { userId: user.id } });

  const clientIds = new Map<string, string>();
  for (const client of clients) {
    const created = await prisma.client.create({
      data: {
        userId: user.id,
        name: client.name,
        company: client.company,
        email: client.email,
        address: client.address,
        notes: client.notes,
      },
    });
    clientIds.set(client.key, created.id);
  }

  const today = todayUtc();
  let sequence = 0;

  for (const invoice of invoices) {
    sequence += 1;
    const clientId = clientIds.get(invoice.clientKey);
    if (!clientId) throw new Error(`Unknown client key: ${invoice.clientKey}`);

    const totals = computeTotals(invoice.items, invoice.taxRate);
    const issueDate = addDays(today, invoice.issueInDays);
    const dueDate = addDays(today, invoice.dueInDays);

    await prisma.invoice.create({
      data: {
        userId: user.id,
        clientId,
        number: `INV-${String(sequence).padStart(4, '0')}`,
        publicId: invoice.publicId ?? crypto.randomBytes(9).toString('base64url'),
        status: invoice.status,
        issueDate,
        dueDate,
        currency: user.currency,
        taxRate: invoice.taxRate,
        subtotalCents: totals.subtotalCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        notes: invoice.notes,
        sentAt: invoice.sentInDays ? addDays(today, invoice.sentInDays) : null,
        paidAt: invoice.paidInDays ? addDays(today, invoice.paidInDays) : null,
        items: {
          create: totals.lines.map((line, index) => ({
            description: line.description,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            amountCents: line.amountCents,
            position: index,
          })),
        },
      },
    });
  }

  await prisma.user.update({ where: { id: user.id }, data: { nextInvoiceNumber: sequence + 1 } });

  console.log(`Seeded demo account: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log(`${clients.length} clients, ${invoices.length} invoices.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
