import crypto from 'node:crypto';
import type { InvoiceStatus, Prisma } from '@prisma/client';
import { todayUtc, parseDateOnly } from '../lib/dates';
import { conflict, notFound } from '../lib/http';
import { toCents } from '../lib/money';
import { prisma } from './prisma';
import { computeTotals } from '../lib/totals';
import type { InvoiceInput } from '../validation/invoice.schema';

export const invoiceInclude = {
  client: true,
  items: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.InvoiceInclude;

export type InvoiceWithClient = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

export const publicInvoiceInclude = {
  client: true,
  items: { orderBy: { position: 'asc' as const } },
  user: {
    select: {
      businessName: true,
      businessEmail: true,
      businessPhone: true,
      businessAddress: true,
      currency: true,
      taxRegistrationNumber: true,
      invoiceLanguage: true,
      logoMimeType: true,
      // Needed to draw the logo into the PDF; only read for a single invoice.
      logoData: true,
    },
  },
} satisfies Prisma.InvoiceInclude;

export type PublicInvoice = Prisma.InvoiceGetPayload<{ include: typeof publicInvoiceInclude }>;

export interface InvoiceFilters {
  status?: InvoiceStatus | 'ALL';
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface InvoicePage {
  invoices: InvoiceWithClient[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function generatePublicId(): string {
  // 72 bits of randomness: unguessable, URL safe, short enough to share.
  return crypto.randomBytes(9).toString('base64url');
}

/** Marks every sent invoice whose due date has passed as overdue. */
export async function refreshOverdue(userId: string): Promise<number> {
  const result = await prisma.invoice.updateMany({
    where: { userId, status: 'SENT', dueDate: { lt: todayUtc() } },
    data: { status: 'OVERDUE' },
  });
  return result.count;
}

export async function list(userId: string, filters: InvoiceFilters = {}): Promise<InvoicePage> {
  await refreshOverdue(userId);

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 10));

  const where: Prisma.InvoiceWhereInput = { userId };
  if (filters.status && filters.status !== 'ALL') where.status = filters.status;
  if (filters.q) {
    where.OR = [
      { number: { contains: filters.q, mode: 'insensitive' } },
      { client: { name: { contains: filters.q, mode: 'insensitive' } } },
      { client: { company: { contains: filters.q, mode: 'insensitive' } } },
    ];
  }

  const [total, invoices] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      include: invoiceInclude,
      orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return { invoices, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function findById(userId: string, invoiceId: string): Promise<InvoiceWithClient> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, userId },
    include: invoiceInclude,
  });
  if (!invoice) throw notFound('Invoice not found');
  return invoice;
}

/**
 * Looks an invoice up by its shareable id. `publishedOnly` is what the public
 * routes use: a draft has never been sent to the client, so its link must behave
 * exactly like a link that does not exist.
 */
export async function findByPublicId(
  publicId: string,
  options: { publishedOnly?: boolean } = {},
): Promise<PublicInvoice> {
  const invoice = await prisma.invoice.findUnique({
    where: { publicId },
    include: publicInvoiceInclude,
  });
  if (!invoice) throw notFound('Invoice not found');
  if (options.publishedOnly && invoice.status === 'DRAFT') throw notFound('Invoice not found');
  return invoice;
}

export async function create(userId: string, input: InvoiceInput): Promise<InvoiceWithClient> {
  const client = await prisma.client.findFirst({ where: { id: input.clientId, userId }, select: { id: true } });
  if (!client) throw notFound('Client not found');

  const totals = computeTotals(
    input.items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unitPriceCents: toCents(item.unitPrice),
    })),
    input.taxRate,
  );

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: { nextInvoiceNumber: { increment: 1 } },
      select: { nextInvoiceNumber: true, invoicePrefix: true, currency: true },
    });

    const sequence = user.nextInvoiceNumber - 1;
    const number = `${user.invoicePrefix}-${String(sequence).padStart(4, '0')}`;

    return tx.invoice.create({
      data: {
        userId,
        clientId: client.id,
        number,
        publicId: generatePublicId(),
        status: 'DRAFT',
        issueDate: parseDateOnly(input.issueDate),
        dueDate: parseDateOnly(input.dueDate),
        currency: user.currency,
        taxRate: input.taxRate,
        subtotalCents: totals.subtotalCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        notes: input.notes ?? null,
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
      include: invoiceInclude,
    });
  });
}

/** Replaces every field on a draft invoice. Sent, paid and overdue invoices are immutable. */
export async function update(
  userId: string,
  invoiceId: string,
  input: InvoiceInput,
): Promise<InvoiceWithClient> {
  const invoice = await findById(userId, invoiceId);
  if (invoice.status !== 'DRAFT') throw conflict('Only draft invoices can be edited');

  const client = await prisma.client.findFirst({ where: { id: input.clientId, userId }, select: { id: true } });
  if (!client) throw notFound('Client not found');

  const totals = computeTotals(
    input.items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unitPriceCents: toCents(item.unitPrice),
    })),
    input.taxRate,
  );

  return prisma.$transaction(async (tx) => {
    // Take the row for the rest of the transaction, conditional on it still
    // being a draft. Two edits at once then run one after the other instead of
    // interleaving their deletes and inserts, which would leave the invoice
    // holding both sets of line items.
    const locked = await tx.invoice.updateMany({
      where: { id: invoice.id, userId, status: 'DRAFT' },
      data: { updatedAt: new Date() },
    });
    if (locked.count === 0) throw conflict('Only draft invoices can be edited');

    await tx.invoiceItem.deleteMany({ where: { invoiceId: invoice.id } });
    return tx.invoice.update({
      where: { id: invoice.id },
      data: {
        clientId: client.id,
        issueDate: parseDateOnly(input.issueDate),
        dueDate: parseDateOnly(input.dueDate),
        taxRate: input.taxRate,
        subtotalCents: totals.subtotalCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        notes: input.notes ?? null,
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
      include: invoiceInclude,
    });
  });
}

export async function setStatus(
  userId: string,
  invoiceId: string,
  target: 'DRAFT' | 'SENT' | 'PAID',
): Promise<InvoiceWithClient> {
  const invoice = await findById(userId, invoiceId);

  if (invoice.status === 'PAID') throw conflict('This invoice is already paid');
  if (target === 'DRAFT') throw conflict('An invoice cannot be moved back to draft');
  if (target === 'SENT' && invoice.status !== 'DRAFT') {
    throw conflict('Only a draft invoice can be marked as sent');
  }

  const data =
    target === 'SENT'
      ? { status: 'SENT' as InvoiceStatus, sentAt: invoice.sentAt ?? new Date() }
      : { status: 'PAID' as InvoiceStatus, paidAt: new Date() };

  // The status is part of the write, not only of the check above: a request
  // that raced this one cannot send a deleted invoice or reopen a paid one.
  const guard = target === 'SENT' ? { status: 'DRAFT' as const } : { status: { not: 'PAID' as const } };
  const changed = await prisma.invoice.updateMany({ where: { id: invoice.id, userId, ...guard }, data });

  if (changed.count === 0) {
    throw conflict(
      target === 'SENT' ? 'Only a draft invoice can be marked as sent' : 'This invoice is already paid',
    );
  }

  return findById(userId, invoice.id);
}

/**
 * What the public page's button does now: the client reports that they paid.
 *
 * A stranger holding the link can no longer mark an invoice paid, because that
 * would let anyone write off a real debt. The claim is recorded and the owner
 * confirms it with `markPaid` from their own session.
 */
export async function claimPaid(publicId: string): Promise<PublicInvoice> {
  const invoice = await findByPublicId(publicId, { publishedOnly: true });
  // Paid already, or already claimed: return the invoice unchanged so pressing
  // the button twice changes nothing.
  if (invoice.status === 'PAID' || invoice.paymentClaimedAt) return invoice;

  return prisma.invoice.update({
    where: { id: invoice.id },
    data: { paymentClaimedAt: new Date() },
    include: publicInvoiceInclude,
  });
}

/** The owner turning a client's claim into a paid invoice. */
export async function markPaid(userId: string, invoiceId: string): Promise<InvoiceWithClient> {
  const invoice = await findById(userId, invoiceId);
  if (invoice.status === 'PAID') throw conflict('This invoice is already paid');

  // Confirming twice at once must not write two paid timestamps over each
  // other, so the "still unpaid" test is part of the update itself.
  const changed = await prisma.invoice.updateMany({
    where: { id: invoice.id, userId, status: { not: 'PAID' } },
    data: { status: 'PAID', paidAt: new Date() },
  });
  if (changed.count === 0) throw conflict('This invoice is already paid');

  return findById(userId, invoice.id);
}

/** The owner saying the client's claim was wrong: the invoice stays unpaid. */
export async function dismissClaim(userId: string, invoiceId: string): Promise<InvoiceWithClient> {
  const invoice = await findById(userId, invoiceId);
  return prisma.invoice.update({
    where: { id: invoice.id },
    data: { paymentClaimedAt: null },
    include: invoiceInclude,
  });
}

export async function remove(userId: string, invoiceId: string): Promise<void> {
  const invoice = await findById(userId, invoiceId);
  if (invoice.status !== 'DRAFT') {
    throw conflict('Only draft invoices can be deleted. Sent invoices stay on record.');
  }

  // Deleting on the status rather than after checking it: an invoice sent in the
  // meantime is no longer a draft and the delete simply matches nothing.
  const deleted = await prisma.invoice.deleteMany({ where: { id: invoice.id, userId, status: 'DRAFT' } });
  if (deleted.count === 0) {
    throw conflict('Only draft invoices can be deleted. Sent invoices stay on record.');
  }
}
