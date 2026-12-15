import type { Request, Response } from 'express';
import { pathParam } from '../../lib/request';
import * as Invoice from '../../models/invoice.model';
import { renderInvoicePdf } from '../../views/pdf/invoice-pdf';
import { publicInvoicePage } from '../../views/pages/public-invoice';

/**
 * Everything under /i is unauthenticated, so it only ever serves invoices the
 * owner has already sent. Drafts answer 404 exactly like an unknown id.
 */
export async function show(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.findByPublicId(pathParam(req.params.publicId), { publishedOnly: true });
  res.send(
    publicInvoicePage({
      invoice,
      notice: req.query.paid ? 'Payment recorded. Thank you!' : null,
      error: null,
    }),
  );
}

export async function downloadPdf(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.findByPublicId(pathParam(req.params.publicId), { publishedOnly: true });
  const pdf = await renderInvoicePdf(invoice);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.number}.pdf"`);
  res.setHeader('Content-Length', String(pdf.length));
  res.send(pdf);
}

export async function pay(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.markPaid(pathParam(req.params.publicId));
  res.redirect(`/i/${invoice.publicId}?paid=1`);
}
