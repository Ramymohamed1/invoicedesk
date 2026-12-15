import type { Response } from 'express';
import { addDays, toDateOnly, todayUtc } from '../../lib/dates';
import type { InvoiceWithClient } from '../../models/invoice.model';
import type { InvoiceFormValues } from '../../views/pages/invoices';
import type { InvoiceStatus } from '@prisma/client';

export const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export interface Flash {
  notice: string | null;
  error: string | null;
}

/** Page controllers pass one-off messages through the query string instead of a session. */
export function flash(req: { query: unknown }): Flash {
  const query = req.query as Record<string, unknown>;
  return {
    notice: text(query.notice) || null,
    error: text(query.error) || null,
  };
}

export function redirectWith(res: Response, path: string, options: { notice?: string; error?: string } = {}): void {
  const params = new URLSearchParams();
  if (options.notice) params.set('notice', options.notice);
  if (options.error) params.set('error', options.error);
  const query = params.toString();
  res.redirect(`${path}${query ? `${path.includes('?') ? '&' : '?'}${query}` : ''}`);
}

/**
 * Only same site paths are accepted as a post login destination.
 *
 * A browser treats "\\host" and "/\\host" as protocol relative, so a single
 * leading slash is not enough: the value has to start with "/" and must not
 * start with "//" or contain a backslash at all.
 */
export function safeNext(next: string): string {
  if (!next.startsWith('/')) return '/dashboard';
  if (next.startsWith('//')) return '/dashboard';
  if (next.includes('\\')) return '/dashboard';
  if (/[\u0000-\u001f\u007f]/.test(next)) return '/dashboard';

  // Reject anything that is not a plain path once the browser has resolved it.
  try {
    const resolved = new URL(next, 'http://placeholder.invalid');
    if (resolved.origin !== 'http://placeholder.invalid') return '/dashboard';
  } catch {
    return '/dashboard';
  }

  return next;
}

export function parseStatus(value: unknown): InvoiceStatus | 'ALL' {
  const status = text(value).toUpperCase();
  return status === 'DRAFT' || status === 'SENT' || status === 'PAID' || status === 'OVERDUE' ? status : 'ALL';
}

/** HTML forms post items[0][description] and friends, which arrive as an object or an array. */
export function normalizeItems(raw: unknown): InvoiceFormValues['items'] {
  if (!raw) return [{ description: '', quantity: '1', unitPrice: '0' }];
  const list = Array.isArray(raw)
    ? raw
    : Object.keys(raw as Record<string, unknown>)
        .sort((a, b) => Number(a) - Number(b))
        .map((key) => (raw as Record<string, unknown>)[key]);

  return list.map((entry) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      description: text(item.description),
      quantity: text(item.quantity) || '1',
      unitPrice: text(item.unitPrice) || '0',
    };
  });
}

export function formValuesFromBody(body: Record<string, unknown>): InvoiceFormValues {
  return {
    clientId: text(body.clientId),
    issueDate: text(body.issueDate),
    dueDate: text(body.dueDate),
    taxRate: text(body.taxRate) || '0',
    notes: text(body.notes),
    items: normalizeItems(body.items),
  };
}

export function formValuesFromInvoice(invoice: InvoiceWithClient): InvoiceFormValues {
  return {
    clientId: invoice.clientId,
    issueDate: toDateOnly(invoice.issueDate),
    dueDate: toDateOnly(invoice.dueDate),
    taxRate: Number(invoice.taxRate).toString(),
    notes: invoice.notes ?? '',
    items: invoice.items.map((item) => ({
      description: item.description,
      quantity: Number(item.quantity).toString(),
      unitPrice: (item.unitPriceCents / 100).toFixed(2),
    })),
  };
}

export function emptyInvoiceForm(): InvoiceFormValues {
  const today = todayUtc();
  return {
    clientId: '',
    issueDate: toDateOnly(today),
    dueDate: toDateOnly(addDays(today, 14)),
    taxRate: '0',
    notes: '',
    items: [{ description: '', quantity: '1', unitPrice: '0' }],
  };
}
