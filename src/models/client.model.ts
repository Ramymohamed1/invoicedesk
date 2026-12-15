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
  await findById(userId, clientId);
  const invoiceCount = await prisma.invoice.count({ where: { clientId } });
  if (invoiceCount > 0) {
    throw conflict(
      `This client has ${invoiceCount} invoice${invoiceCount === 1 ? '' : 's'} and cannot be deleted. Delete the invoices first.`,
    );
  }
  await prisma.client.delete({ where: { id: clientId } });
}
