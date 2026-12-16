import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Prisma } from '@prisma/client';
import { addDays, todayUtc } from './dates';
import { computeTotals, type LineItemInput } from './totals';
import { GUEST_EMAIL_DOMAIN, GUEST_EMAIL_PREFIX_FOR_QUERIES, GUEST_MAX_AGE_DAYS } from './demo';
import { prisma } from '../models/prisma';

/**
 * Demo workspaces.
 *
 * Every visitor gets a workspace of their own instead of sharing one account:
 * the first page load creates a guest user, fills it with the sample data below
 * and puts a session cookie in the browser. Every query in the app already
 * scopes by userId, so two visitors can never see or change each other's
 * invoices, and a reset only ever rebuilds the rows of the visitor who asked.
 *
 * The seeded showcase account is deliberately separate: it owns the invoice the
 * portfolio page links to, and a guest session can never reach it.
 */

/**
 * A valid hash of a value nobody knows, shared by every guest. A guest signs in
 * with a cookie and never with a password, so this only has to be a hash that no
 * password matches.
 */
const UNUSABLE_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('base64url'), 10);

/** The account `npm run db:seed` creates; it owns the documented sample link. */
const SHOWCASE_EMAIL = 'demo@invoicedesk.dev';

/** The business the sample invoices belong to. */
const DEMO_BUSINESS = {
  businessName: 'Ramy Mohamed Studio',
  businessEmail: 'demo@invoicedesk.dev',
  businessPhone: '+20 100 123 4567',
  businessAddress: '12 El Gomhoreya Street\nMansoura, Egypt',
  currency: 'USD',
  invoicePrefix: 'INV',
  taxRegistrationNumber: '542-123-456',
  invoiceLanguage: 'en',
} as const;

const DEMO_CLIENTS = [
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
] as const;

interface DemoInvoice {
  clientKey: string;
  /** The showcase invoice keeps one fixed public id, so a documented link stays put. */
  showcase?: boolean;
  issueInDays: number;
  dueInDays: number;
  status: 'DRAFT' | 'SENT' | 'PAID' | 'OVERDUE';
  taxRate: number;
  notes: string;
  items: LineItemInput[];
  paidInDays?: number;
  sentInDays?: number;
}

const DEMO_INVOICES: DemoInvoice[] = [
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
    // Sent on purpose: a visitor sees an unpaid invoice and can try the
    // "I have paid" flow from the public page.
    showcase: true,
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

export interface SeedOptions {
  /** A fixed public id keeps a documented sample link stable across re-seeds. */
  showcasePublicId?: string;
}

/** 72 bits of randomness, the same shape the app uses for a shareable invoice link. */
function newPublicId(): string {
  return crypto.randomBytes(9).toString('base64url');
}

async function writeDemoData(db: Prisma.TransactionClient, userId: string, options: SeedOptions): Promise<void> {
  const clientIds = new Map<string, string>();

  for (const client of DEMO_CLIENTS) {
    const created = await db.client.create({
      data: {
        userId,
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

  for (const invoice of DEMO_INVOICES) {
    sequence += 1;
    const clientId = clientIds.get(invoice.clientKey);
    if (!clientId) throw new Error(`Unknown demo client: ${invoice.clientKey}`);

    const totals = computeTotals(invoice.items, invoice.taxRate);
    const fixedId = invoice.showcase ? options.showcasePublicId : undefined;

    await db.invoice.create({
      data: {
        userId,
        clientId,
        number: `INV-${String(sequence).padStart(4, '0')}`,
        publicId: fixedId ?? newPublicId(),
        status: invoice.status,
        issueDate: addDays(today, invoice.issueInDays),
        dueDate: addDays(today, invoice.dueInDays),
        currency: DEMO_BUSINESS.currency,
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

  await db.user.update({ where: { id: userId }, data: { nextInvoiceNumber: sequence + 1 } });
}

export interface GuestSession {
  id: string;
  tokenVersion: number;
}

/** Creates a fresh workspace for one visitor, already filled with sample data. */
export async function createGuestTenant(): Promise<GuestSession> {
  const suffix = crypto.randomBytes(10).toString('hex');

  return prisma.$transaction(
    async (tx) => {
      const user = await tx.user.create({
        data: {
          email: `${GUEST_EMAIL_PREFIX_FOR_QUERIES}${suffix}@${GUEST_EMAIL_DOMAIN}`,
          passwordHash: UNUSABLE_PASSWORD_HASH,
          ...DEMO_BUSINESS,
        },
        select: { id: true, tokenVersion: true },
      });
      await writeDemoData(tx, user.id, {});
      return user;
    },
    { timeout: 20_000 },
  );
}

/**
 * Puts one workspace back to the sample data. Everything it deletes belongs to
 * this user only, so a reset cannot touch another visitor or the showcase
 * account.
 */
export async function resetTenant(userId: string, options: SeedOptions = {}): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      // One reset per workspace at a time: two tabs pressing the button together
      // would otherwise both rewrite the same rows and collide on the numbers.
      await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${userId} FOR UPDATE`;

      // Line items cascade from the invoice row.
      await tx.invoice.deleteMany({ where: { userId } });
      await tx.client.deleteMany({ where: { userId } });
      await writeDemoData(tx, userId, options);
    },
    { timeout: 20_000 },
  );
}

/**
 * Ends every session that was issued for the showcase account while sign-in was
 * still open. The sample credentials are in the README, so a cookie handed out
 * back then could still delete the invoice the portfolio page links to. Bumping
 * the token version retires all of them at once.
 */
export async function revokeShowcaseSessions(): Promise<number> {
  const result = await prisma.user.updateMany({
    where: { email: SHOWCASE_EMAIL },
    data: { tokenVersion: { increment: 1 } },
  });

  return result.count;
}

/** Deletes guest workspaces older than maxAgeDays. Returns how many went. */
export async function sweepGuests(maxAgeDays = GUEST_MAX_AGE_DAYS): Promise<number> {
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);

  const result = await prisma.user.deleteMany({
    where: {
      email: { startsWith: GUEST_EMAIL_PREFIX_FOR_QUERIES, endsWith: `@${GUEST_EMAIL_DOMAIN}` },
      createdAt: { lt: cutoff },
    },
  });

  return result.count;
}
