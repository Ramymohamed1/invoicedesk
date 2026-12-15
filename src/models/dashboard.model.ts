import type { InvoiceStatus } from '@prisma/client';
import { prisma } from './prisma';

export interface DashboardSummary {
  totalInvoicedCents: number;
  paidCents: number;
  outstandingCents: number;
  draftCents: number;
  overdueCents: number;
  overdueCount: number;
  counts: Record<InvoiceStatus, number>;
  clientCount: number;
}

export async function summary(userId: string): Promise<DashboardSummary> {
  const [grouped, clientCount] = await Promise.all([
    prisma.invoice.groupBy({
      by: ['status'],
      where: { userId },
      _sum: { totalCents: true },
      _count: { _all: true },
    }),
    prisma.client.count({ where: { userId } }),
  ]);

  const counts: Record<InvoiceStatus, number> = { DRAFT: 0, SENT: 0, PAID: 0, OVERDUE: 0 };
  const sums: Record<InvoiceStatus, number> = { DRAFT: 0, SENT: 0, PAID: 0, OVERDUE: 0 };

  for (const row of grouped) {
    counts[row.status] = row._count._all;
    sums[row.status] = row._sum.totalCents ?? 0;
  }

  return {
    totalInvoicedCents: sums.SENT + sums.PAID + sums.OVERDUE,
    paidCents: sums.PAID,
    outstandingCents: sums.SENT + sums.OVERDUE,
    draftCents: sums.DRAFT,
    overdueCents: sums.OVERDUE,
    overdueCount: counts.OVERDUE,
    counts,
    clientCount,
  };
}
