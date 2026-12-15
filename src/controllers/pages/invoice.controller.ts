import type { Request, Response } from 'express';
import { pathParam, queryText } from '../../lib/request';
import { toInvoiceLang } from '../../lib/i18n';
import { HttpError } from '../../lib/http';
import { publicInvoiceUrl } from '../../lib/url';
import { currentUser } from '../../middleware/auth';
import { toFieldErrors } from '../../middleware/validate';
import * as Client from '../../models/client.model';
import * as Invoice from '../../models/invoice.model';
import { invoiceInputSchema } from '../../validation/invoice.schema';
import { renderInvoicePdf } from '../../views/pdf/invoice-pdf';
import { invoiceDetailPage, invoiceFormPage } from '../../views/pages/invoices';
import { emptyInvoiceForm, flash, formValuesFromBody, formValuesFromInvoice, redirectWith, text } from './page-helpers';

export function index(_req: Request, res: Response): void {
  res.redirect('/dashboard');
}

export async function createForm(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const clients = await Client.list(user.id);
  res.send(invoiceFormPage({ user, clients, values: emptyInvoiceForm(), mode: 'create', error: flash(req).error }));
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const values = formValuesFromBody(req.body as Record<string, unknown>);
  const parsed = invoiceInputSchema.safeParse({ ...req.body, items: values.items });

  if (!parsed.success) {
    const clients = await Client.list(user.id);
    res.status(422).send(
      invoiceFormPage({
        user,
        clients,
        values,
        errors: toFieldErrors(parsed.error),
        mode: 'create',
        error: 'Please fix the highlighted fields.',
      }),
    );
    return;
  }

  const invoice = await Invoice.create(user.id, parsed.data);
  redirectWith(res, `/invoices/${invoice.id}`, { notice: `Invoice ${invoice.number} saved as a draft.` });
}

export async function show(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const invoice = await Invoice.findById(user.id, pathParam(req.params.id));
  const messages = flash(req);

  res.send(
    invoiceDetailPage({
      user,
      invoice,
      publicUrl: publicInvoiceUrl(req, invoice.publicId),
      notice: messages.notice,
      error: messages.error,
    }),
  );
}

export async function editForm(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const invoice = await Invoice.findById(user.id, pathParam(req.params.id));

  if (invoice.status !== 'DRAFT') {
    redirectWith(res, `/invoices/${invoice.id}`, { error: 'Only draft invoices can be edited.' });
    return;
  }

  const clients = await Client.list(user.id);
  res.send(
    invoiceFormPage({
      user,
      clients,
      values: formValuesFromInvoice(invoice),
      mode: 'edit',
      invoiceId: invoice.id,
      invoiceNumber: invoice.number,
      error: flash(req).error,
    }),
  );
}

export async function update(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const values = formValuesFromBody(req.body as Record<string, unknown>);
  const parsed = invoiceInputSchema.safeParse({ ...req.body, items: values.items });

  if (!parsed.success) {
    const clients = await Client.list(user.id);
    const invoice = await Invoice.findById(user.id, pathParam(req.params.id));
    res.status(422).send(
      invoiceFormPage({
        user,
        clients,
        values,
        errors: toFieldErrors(parsed.error),
        mode: 'edit',
        invoiceId: invoice.id,
        invoiceNumber: invoice.number,
        error: 'Please fix the highlighted fields.',
      }),
    );
    return;
  }

  try {
    const invoice = await Invoice.update(user.id, pathParam(req.params.id), parsed.data);
    redirectWith(res, `/invoices/${invoice.id}`, { notice: 'Draft updated.' });
  } catch (error) {
    if (error instanceof HttpError) {
      redirectWith(res, `/invoices/${pathParam(req.params.id)}`, { error: error.message });
      return;
    }
    throw error;
  }
}

export async function setStatus(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const status = text(req.body.status);

  if (status !== 'SENT' && status !== 'PAID') {
    redirectWith(res, `/invoices/${pathParam(req.params.id)}`, { error: 'Unknown status.' });
    return;
  }

  try {
    const invoice = await Invoice.setStatus(user.id, pathParam(req.params.id), status);
    redirectWith(res, `/invoices/${invoice.id}`, {
      notice: status === 'PAID' ? 'Invoice marked as paid.' : 'Invoice marked as sent.',
    });
  } catch (error) {
    if (error instanceof HttpError) {
      redirectWith(res, `/invoices/${pathParam(req.params.id)}`, { error: error.message });
      return;
    }
    throw error;
  }
}

/** The owner accepting a client's payment claim: this is what marks it paid. */
export async function confirmPayment(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  try {
    const invoice = await Invoice.markPaid(user.id, pathParam(req.params.id));
    redirectWith(res, `/invoices/${invoice.id}`, { notice: `${invoice.number} marked as paid.` });
  } catch (error) {
    if (error instanceof HttpError) {
      redirectWith(res, `/invoices/${pathParam(req.params.id)}`, { error: error.message });
      return;
    }
    throw error;
  }
}

/** The owner rejecting a claim: the invoice stays unpaid and the claim is cleared. */
export async function dismissClaim(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  try {
    const invoice = await Invoice.dismissClaim(user.id, pathParam(req.params.id));
    redirectWith(res, `/invoices/${invoice.id}`, {
      notice: `Payment claim on ${invoice.number} dismissed. The invoice is still unpaid.`,
    });
  } catch (error) {
    if (error instanceof HttpError) {
      redirectWith(res, `/invoices/${pathParam(req.params.id)}`, { error: error.message });
      return;
    }
    throw error;
  }
}

export async function destroy(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  try {
    await Invoice.remove(user.id, pathParam(req.params.id));
    redirectWith(res, '/dashboard', { notice: 'Draft invoice deleted.' });
  } catch (error) {
    if (error instanceof HttpError) {
      redirectWith(res, `/invoices/${pathParam(req.params.id)}`, { error: error.message });
      return;
    }
    throw error;
  }
}

export async function downloadPdf(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const own = await Invoice.findById(user.id, pathParam(req.params.id));
  const invoice = await Invoice.findByPublicId(own.publicId);
  const requested = queryText(req.query.lang);
  const lang = requested ? toInvoiceLang(requested, toInvoiceLang(invoice.user.invoiceLanguage)) : undefined;
  const pdf = await renderInvoicePdf(invoice, lang ? { lang } : {});

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.number}.pdf"`);
  res.setHeader('Content-Length', String(pdf.length));
  res.send(pdf);
}
