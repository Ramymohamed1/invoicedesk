import { conflict, notFound } from '../lib/http';
import { prisma } from './prisma';
import type { ClientInput } from '../validation/client.schema';

const clientSelect = {
  id: true,
  name: true,
  company: true,
  email: true,
  address: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function list(userId: string, search?: string) {
  const where = search
    ? {
        userId,
        OR: [
          { name: { contains: search, mode: 'insensitive' as const } },
          { company: { contains: search, mode: 'insensitive' as const } },
          { email: { contains: search, mode: 'insensitive' as const } },
        ],
      }
    : { userId };

  return prisma.client.findMany({
    where,
    select: { ...clientSelect, _count: { select: { invoices: true } } },
    orderBy: { name: 'asc' },
  });
}

export async function findById(userId: string, clientId: string) {
  const client = await prisma.client.findFirst({ where: { id: clientId, userId }, select: clientSelect });
  if (!client) throw notFound('Client not found');
  return client;
}

export function create(userId: string, input: ClientInput) {
  return prisma.client.create({
    data: {
      userId,
      name: input.name,
      company: input.company ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
      notes: input.notes ?? null,
    },
    select: clientSelect,
  });
}

export async function update(userId: string, clientId: string, input: ClientInput) {
  await findById(userId, clientId);
  return prisma.client.update({
    where: { id: clientId },
    data: {
      name: input.name,
      company: input.company ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
      notes: input.notes ?? null,
    },
    select: clientSelect,
  });
}

export async function remove(userId: string, clientId: string) {
  await prisma.$transaction(async (tx) => {
    const client = await tx.client.findFirst({ where: { id: clientId, userId }, select: { id: true } });
    if (!client) throw notFound('Client not found');

    const invoiceCount = await tx.invoice.count({ where: { clientId } });
    if (invoiceCount > 0) throw conflict(hasInvoicesMessage(invoiceCount));

    try {
      await tx.client.delete({ where: { id: clientId } });
    } catch (error) {
      // An invoice created while this ran keeps the client alive: the foreign
      // key refuses the delete, and the visitor gets the same answer as above
      // instead of a 500.
      if (isForeignKeyViolation(error)) throw conflict(hasInvoicesMessage(1));
      throw error;
    }
  });
}

function hasInvoicesMessage(count: number): string {
  return `This client has ${count} invoice${count === 1 ? '' : 's'} and cannot be deleted. Delete the invoices first.`;
}

/** Prisma reports a broken foreign key as P2003. */
function isForeignKeyViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2003';
}
