import type { Request, Response } from 'express';
import { pathParam, queryInt } from '../../lib/request';
import { publicInvoiceUrl } from '../../lib/url';
import { invoiceInclude } from '../../models/invoice.model';
import { prisma } from '../../models/prisma';

/**
 * Read-only window on the seeded demo workspace.
 *
 * These handlers exist so the API documentation at /docs can be tried out by
 * anyone without an account. They only ever read, they only ever look at the
 * showcase workspace that `npm run db:seed` creates, and they never accept a
 * body, so a stranger cannot reach a visitor's workspace or a real customer.
 * Every other /api/v1 route still needs a bearer token.
 */

const SHOWCASE_EMAIL = 'demo@invoicedesk.dev';

const NOT_SEEDED = 'The demo workspace has not been seeded on this deployment, so there is nothing to show.';

async function showcaseUserId(): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { email: SHOWCASE_EMAIL }, select: { id: true } });
  return user?.id ?? null;
}

export async function summary(req: Request, res: Response): Promise<void> {
  const userId = await showcaseUserId();
  if (!userId) {
    res.json({ data: null, meta: { workspace: 'demo', note: NOT_SEEDED } });
    return;
  }

  const [clientCount, invoices] = await Promise.all([
    prisma.client.count({ where: { userId } }),
    prisma.invoice.findMany({ where: { userId }, select: { status: true, totalCents: true } }),
  ]);

  const byStatus: Record<string, number> = { DRAFT: 0, SENT: 0, PAID: 0, OVERDUE: 0 };
  let outstandingCents = 0;
  let paidCents = 0;

  for (const invoice of invoices) {
    byStatus[invoice.status] = (byStatus[invoice.status] ?? 0) + 1;
    if (invoice.status === 'PAID') paidCents += invoice.totalCents;
    else outstandingCents += invoice.totalCents;
  }

  res.json({
    data: {
      clients: clientCount,
      invoices: invoices.length,
      byStatus,
      outstandingCents,
      paidCents,
      currency: 'USD',
    },
    meta: { workspace: 'demo' },
  });
}

export async function clients(req: Request, res: Response): Promise<void> {
  const userId = await showcaseUserId();
  if (!userId) {
    res.json({ data: [], meta: { workspace: 'demo', total: 0, note: NOT_SEEDED } });
    return;
  }

  // Internal notes stay internal: the demo API hands out what an invoice shows.
  const rows = await prisma.client.findMany({
    where: { userId },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, company: true, email: true, address: true },
  });

  res.json({ data: rows, meta: { workspace: 'demo', total: rows.length } });
}

export async function invoices(req: Request, res: Response): Promise<void> {
  const userId = await showcaseUserId();
  if (!userId) {
    res.json({ data: [], meta: { workspace: 'demo', total: 0, page: 1, pageSize: 0, totalPages: 0, note: NOT_SEEDED } });
    return;
  }

  const page = queryInt(req.query.page, 1, 1, 100);
  const pageSize = queryInt(req.query.pageSize, 20, 1, 50);

  const [total, rows] = await Promise.all([
    prisma.invoice.count({ where: { userId } }),
    prisma.invoice.findMany({
      where: { userId },
      include: invoiceInclude,
      orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  res.json({
    data: rows.map((invoice) => ({ ...invoice, publicUrl: publicInvoiceUrl(req, invoice.publicId) })),
    meta: {
      workspace: 'demo',
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export async function invoiceByNumber(req: Request, res: Response): Promise<void> {
  const userId = await showcaseUserId();
  const number = pathParam(req.params.number);

  const invoice = userId
    ? await prisma.invoice.findFirst({
        where: { userId, number: { equals: number, mode: 'insensitive' } },
        include: invoiceInclude,
      })
    : null;

  if (!invoice) {
    res.status(404).json({
      error: { message: `No invoice numbered ${number} in the demo workspace.` },
    });
    return;
  }

  res.json({ data: { ...invoice, publicUrl: publicInvoiceUrl(req, invoice.publicId) }, meta: { workspace: 'demo' } });
}
