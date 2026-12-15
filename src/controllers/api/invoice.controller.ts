import type { Request, Response } from 'express';
import { publicInvoiceUrl } from '../../lib/url';
import { pathParam, queryInt, queryText } from '../../lib/request';
import { currentUser } from '../../middleware/auth';
import * as Invoice from '../../models/invoice.model';
import { renderInvoicePdf } from '../../views/pdf/invoice-pdf';
import type { InvoiceInput, InvoiceStatusInput } from '../../validation/invoice.schema';
import type { InvoiceStatus } from '@prisma/client';

const STATUSES: (InvoiceStatus | 'ALL')[] = ['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'ALL'];

function parseStatusFilter(value: string | undefined): InvoiceStatus | 'ALL' {
  const status = value?.toUpperCase() as InvoiceStatus | 'ALL' | undefined;
  return status && STATUSES.includes(status) ? status : 'ALL';
}

export async function index(req: Request, res: Response): Promise<void> {
  const result = await Invoice.list(currentUser(req).id, {
    status: parseStatusFilter(queryText(req.query.status)),
    q: queryText(req.query.q),
    page: queryInt(req.query.page, 1, 1, 100_000),
    pageSize: queryInt(req.query.pageSize, 20, 1, 50),
  });

  res.json({
    data: result.invoices.map((invoice) => ({ ...invoice, publicUrl: publicInvoiceUrl(req, invoice.publicId) })),
    meta: { total: result.total, page: result.page, pageSize: result.pageSize, totalPages: result.totalPages },
  });
}

export async function create(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.create(currentUser(req).id, req.body as InvoiceInput);
  res.status(201).json({ data: { ...invoice, publicUrl: publicInvoiceUrl(req, invoice.publicId) } });
}

export async function show(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.findById(currentUser(req).id, pathParam(req.params.id));
  res.json({ data: { ...invoice, publicUrl: publicInvoiceUrl(req, invoice.publicId) } });
}

export async function update(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.update(currentUser(req).id, pathParam(req.params.id), req.body as InvoiceInput);
  res.json({ data: { ...invoice, publicUrl: publicInvoiceUrl(req, invoice.publicId) } });
}

export async function setStatus(req: Request, res: Response): Promise<void> {
  const { status } = req.body as InvoiceStatusInput;
  const invoice = await Invoice.setStatus(currentUser(req).id, pathParam(req.params.id), status);
  res.json({ data: { ...invoice, publicUrl: publicInvoiceUrl(req, invoice.publicId) } });
}

export async function destroy(req: Request, res: Response): Promise<void> {
  await Invoice.remove(currentUser(req).id, pathParam(req.params.id));
  res.status(204).send();
}

export async function downloadPdf(req: Request, res: Response): Promise<void> {
  const own = await Invoice.findById(currentUser(req).id, pathParam(req.params.id));
  const invoice = await Invoice.findByPublicId(own.publicId);
  const pdf = await renderInvoicePdf(invoice);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.number}.pdf"`);
  res.send(pdf);
}
