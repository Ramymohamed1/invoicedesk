import type { Request, Response } from 'express';
import { queryText, pathParam } from '../../lib/request';
import { invoiceLabels, toInvoiceLang, type InvoiceLang } from '../../lib/i18n';
import * as Invoice from '../../models/invoice.model';
import * as User from '../../models/user.model';
import { logoBytes } from '../../lib/logo';
import { renderInvoicePdf } from '../../views/pdf/invoice-pdf';
import { publicInvoicePage } from '../../views/pages/public-invoice';

/**
 * Everything under /i is unauthenticated, so it only ever serves invoices the
 * owner has already sent. Drafts answer 404 exactly like an unknown id.
 */
function resolveLang(req: Request, invoice: Invoice.PublicInvoice): InvoiceLang {
  const requested = queryText(req.query.lang);
  const fallback = toInvoiceLang(invoice.user.invoiceLanguage);
  return requested ? toInvoiceLang(requested, fallback) : fallback;
}

export async function show(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.findByPublicId(pathParam(req.params.publicId), { publishedOnly: true });
  const lang = resolveLang(req, invoice);
  const labels = invoiceLabels(lang);

  res.send(
    publicInvoicePage({
      invoice,
      lang,
      notice: req.query.claimed ? labels.claimSentNotice : null,
      error: null,
    }),
  );
}

export async function downloadPdf(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.findByPublicId(pathParam(req.params.publicId), { publishedOnly: true });
  const pdf = await renderInvoicePdf(invoice, { lang: resolveLang(req, invoice) });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.number}.pdf"`);
  res.setHeader('Content-Length', String(pdf.length));
  res.send(pdf);
}

/**
 * The client's report that they paid. It records a claim the owner confirms;
 * it never changes the invoice status, so a link holder cannot write off a debt.
 */
export async function claim(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.claimPaid(pathParam(req.params.publicId));
  const lang = resolveLang(req, invoice);
  res.redirect(`/i/${invoice.publicId}?claimed=1&lang=${lang}`);
}

/** The business logo for the public document, served only for a published invoice. */
export async function logo(req: Request, res: Response): Promise<void> {
  const invoice = await Invoice.findByPublicId(pathParam(req.params.publicId), { publishedOnly: true });
  const stored = await User.findLogo(invoice.userId);
  if (!stored) {
    res.status(404).type('text').send('No logo');
    return;
  }

  res.setHeader('Content-Type', stored.mimeType);
  res.setHeader('Cache-Control', 'no-store');
  res.send(logoBytes(stored.data));
}
